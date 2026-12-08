import { execFileSync, spawn } from "node:child_process";
import process from "node:process";
import { chromium } from "@playwright/test";

const PORT = 1439;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const READY_URL = `${BASE_URL}/tests/browser/pane-hibernation.html`;

function toMb(bytes) {
  return Math.round((bytes / (1024 * 1024)) * 10) / 10;
}

function listChildPids(parentPid) {
  if (!parentPid) return [];
  if (process.platform === "win32") {
    const out = execFileSync(
      "powershell",
      [
        "-NoProfile",
        "-Command",
        `Get-CimInstance Win32_Process -Filter "ParentProcessId = ${parentPid}" | Select-Object -ExpandProperty ProcessId`,
      ],
      { encoding: "utf8" },
    ).trim();
    return out ? out.split(/\r?\n/).map(Number).filter(Boolean) : [];
  }
  const out = execFileSync("/bin/ps", ["-ax", "-o", "pid=,ppid="], {
    encoding: "utf8",
  });
  return out
    .trim()
    .split("\n")
    .map((line) => line.trim().split(/\s+/).map(Number))
    .filter(([pid, ppid]) => ppid === parentPid && Number.isFinite(pid))
    .map(([pid]) => pid);
}

function measureProcessTreeRssBytes(rootPid) {
  if (!rootPid) return 0;
  if (process.platform === "win32") {
    const script = `
      $procs = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, WorkingSetSize;
      $children = @{};
      foreach ($p in $procs) {
        $parent = [int]$p.ParentProcessId;
        if (-not $children.ContainsKey($parent)) { $children[$parent] = @() }
        $children[$parent] += $p;
      }
      $seen = New-Object 'System.Collections.Generic.HashSet[int]';
      $queue = New-Object 'System.Collections.Generic.Queue[int]';
      $queue.Enqueue(${rootPid});
      [long]$sum = 0;
      $count = 0;
      while ($queue.Count -gt 0) {
        $id = $queue.Dequeue();
        if (-not $seen.Add($id)) { continue }
        $row = $procs | Where-Object { [int]$_.ProcessId -eq $id } | Select-Object -First 1;
        if ($row) {
          $sum += [long]$row.WorkingSetSize;
          $count += 1;
        }
        if ($children.ContainsKey($id)) {
          foreach ($child in $children[$id]) { $queue.Enqueue([int]$child.ProcessId) }
        }
      }
      Write-Output "$sum,$count"
    `;
    const out = execFileSync("powershell", ["-NoProfile", "-Command", script], {
      encoding: "utf8",
    }).trim();
    const [sum, count] = out.split(",").map(Number);
    return { rssBytes: sum || 0, processCount: count || 0 };
  }

  const raw = execFileSync("/bin/ps", ["-ax", "-o", "pid=,ppid=,rss="], {
    encoding: "utf8",
  });
  const rows = raw
    .trim()
    .split("\n")
    .map((line) => line.trim().split(/\s+/).map(Number))
    .filter((parts) => parts.length === 3 && parts.every(Number.isFinite));
  const byPid = new Map(rows.map(([pid, ppid, rss]) => [pid, { ppid, rss }]));
  const children = new Map();
  for (const [pid, ppid] of rows) {
    if (!children.has(ppid)) children.set(ppid, []);
    children.get(ppid).push(pid);
  }
  const seen = new Set();
  const queue = [rootPid];
  let rssKb = 0;
  while (queue.length > 0) {
    const pid = queue.shift();
    if (seen.has(pid)) continue;
    seen.add(pid);
    const info = byPid.get(pid);
    if (info) rssKb += info.rss;
    for (const child of children.get(pid) ?? []) queue.push(child);
  }
  return { rssBytes: rssKb * 1024, processCount: seen.size };
}

async function waitForServer(url, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // retry until vite binds
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for Vite server at ${url}`);
}

async function samplePageMemory(page, cdp, browserPid) {
  await cdp.send("HeapProfiler.enable");
  await cdp.send("HeapProfiler.collectGarbage");
  const [counters, heapUsage, details] = await Promise.all([
    cdp.send("Memory.getDOMCounters"),
    cdp.send("Runtime.getHeapUsage"),
    page.evaluate(() => ({
      editorsMounted: document.querySelectorAll(".cm-editor").length,
      terminalsMounted: document.querySelectorAll(".xterm").length,
      domElements: document.getElementsByTagName("*").length,
    })),
  ]);
  const proc = measureProcessTreeRssBytes(browserPid);
  return {
    domNodes: counters.nodes,
    jsEventListeners: counters.jsEventListeners,
    jsHeapUsedMb: toMb(heapUsage.usedSize),
    jsHeapTotalMb: toMb(heapUsage.totalSize),
    editorsMounted: details.editorsMounted,
    terminalsMounted: details.terminalsMounted,
    domElements: details.domElements,
    osRssMb: toMb(proc.rssBytes),
    osProcesses: proc.processCount,
  };
}

async function launchChromium() {
  const args = [
    "--enable-precise-memory-info",
    "--disable-extensions",
    "--no-first-run",
  ];
  const attempts = [
    { label: "playwright-chromium", options: { headless: true, args } },
    { label: "msedge", options: { channel: "msedge", headless: true, args } },
    { label: "chrome", options: { channel: "chrome", headless: true, args } },
  ];
  let lastError;
  for (const attempt of attempts) {
    try {
      const browser = await chromium.launch(attempt.options);
      return { browser, channel: attempt.label };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function main() {
  const jsonOutput = process.argv.includes("--json");
  const viteBin = process.platform === "win32" ? "npx.cmd" : "npx";
  const server = spawn(
    viteBin,
    ["vite", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"],
    {
      stdio: "ignore",
      shell: process.platform === "win32",
    },
  );

  let browser;
  try {
    await waitForServer(READY_URL);
    const beforePids = new Set(listChildPids(process.pid));
    if (server.pid) beforePids.add(server.pid);
    const launched = await launchChromium();
    browser = launched.browser;
    const afterPids = listChildPids(process.pid);
    const browserPid = afterPids.find((pid) => !beforePids.has(pid)) ?? 0;

    // 1. Cold start + 6-session switching
    const sessionPage = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    });
    await sessionPage.addInitScript(() => {
      localStorage.setItem("monocode.newLayoutPromptDismissed", "1");
    });
    const sessionCdp = await sessionPage.context().newCDPSession(sessionPage);
    await sessionPage.goto(`${BASE_URL}/tests/browser/workspace-performance.html`);
    await sessionPage
      .locator('[data-session-drop="workspace-session-0"]')
      .waitFor({ state: "visible", timeout: 60_000 });
    const coldStart = await samplePageMemory(sessionPage, sessionCdp, browserPid);

    const mod = process.platform === "darwin" ? "Meta" : "Control";
    for (let i = 1; i <= 5; i += 1) {
      await sessionPage.keyboard.press(`${mod}+${i + 1}`);
      await sessionPage.waitForTimeout(120);
    }
    const sixSessions = await samplePageMemory(sessionPage, sessionCdp, browserPid);
    await sessionPage.close();

    // 2. 10 mixed tabs (7 CodeMirror editors + 3 terminals) before & after hibernation
    const panePage = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    });
    const paneCdp = await panePage.context().newCDPSession(panePage);
    await panePage.clock.install();
    await panePage.goto(`${BASE_URL}/tests/browser/pane-hibernation.html`);
    await panePage.waitForFunction(
      () =>
        document.querySelectorAll(".cm-editor").length === 7 &&
        document.querySelectorAll(".xterm").length === 3,
      undefined,
      { timeout: 30_000 },
    );
    // Briefly focus a couple tabs so CodeMirror & xterm allocate live viewports/buffers.
    const tabs = panePage.locator('[role="tab"]');
    const tabCount = await tabs.count();
    for (let i = 0; i < Math.min(tabCount, 10); i += 1) {
      await tabs.nth(i).click();
    }
    await tabs.nth(0).click();
    const tenTabsAwake = await samplePageMemory(panePage, paneCdp, browserPid);

    // Advance fake clock past 60s idle threshold to hibernate 9 inactive tabs.
    await panePage.clock.fastForward(61_000);
    await panePage.waitForFunction(
      () =>
        document.querySelectorAll(".cm-editor").length === 1 &&
        document.querySelectorAll(".xterm").length === 0,
      undefined,
      { timeout: 15_000 },
    );
    const tenTabsHibernated = await samplePageMemory(panePage, paneCdp, browserPid);
    await panePage.close();

    const report = {
      platform: process.platform,
      browserChannel: launched.channel,
      coldStart,
      sixSessions,
      tenTabsAwake,
      tenTabsHibernated,
      targets: {
        hibernatedEditorsExpected: 1,
        hibernatedTerminalsExpected: 0,
        hibernationWorked:
          tenTabsHibernated.editorsMounted === 1 &&
          tenTabsHibernated.terminalsMounted === 0 &&
          tenTabsHibernated.domElements < tenTabsAwake.domElements &&
          tenTabsHibernated.domNodes < tenTabsAwake.domNodes,
      },
    };

    if (jsonOutput) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log("\nMonoCode Memory & Hibernation Benchmark\n");
      console.table({
        coldStart,
        sixSessions,
        tenTabsAwake,
        tenTabsHibernated,
      });
      console.log("Targets:", report.targets);
    }

    if (!report.targets.hibernationWorked) {
      process.exitCode = 1;
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (process.platform === "win32" && server.pid) {
      try {
        execFileSync("taskkill", ["/pid", String(server.pid), "/t", "/f"], {
          stdio: "ignore",
        });
      } catch {
        server.kill("SIGTERM");
      }
    } else {
      server.kill("SIGTERM");
    }
  }
}

await main();
