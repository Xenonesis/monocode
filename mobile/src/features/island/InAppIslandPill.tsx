import { useEffect, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type {
  IslandPendingApproval,
  IslandSessionItem,
  IslandSnapshot,
} from "./islandState";

type Props = {
  snapshot: IslandSnapshot;
  onOpenSession: (session: IslandSessionItem) => void;
  onAllowApproval: (approval: IslandPendingApproval) => void;
  onDenyApproval: (approval: IslandPendingApproval) => void;
  onQuickPrompt: (text: string) => void;
};

function dotColorFor(status: IslandSnapshot["status"]): string {
  switch (status) {
    case "approval":
      return "#F59E0B";
    case "question":
      return "#38BDF8";
    case "running":
      return "#22C55E";
    case "disconnected":
      return "#EF4444";
    default:
      return "#64748B";
  }
}

export function InAppIslandPill({
  snapshot,
  onOpenSession,
  onAllowApproval,
  onDenyApproval,
  onQuickPrompt,
}: Props) {
  const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState(false);
  const [prompt, setPrompt] = useState("");
  const pulse = useSharedValue(1);

  const shouldPulse =
    snapshot.status === "running" ||
    snapshot.status === "approval" ||
    snapshot.status === "question";

  useEffect(() => {
    if (shouldPulse) {
      pulse.value = withRepeat(
        withSequence(
          withTiming(0.35, { duration: 650 }),
          withTiming(1, { duration: 650 }),
        ),
        -1,
        true,
      );
    } else {
      pulse.value = withTiming(1, { duration: 200 });
    }
  }, [shouldPulse, pulse]);

  const dotAnimStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
  }));

  const submitPrompt = () => {
    const trimmed = prompt.trim();
    if (!trimmed) return;
    setPrompt("");
    setExpanded(false);
    onQuickPrompt(trimmed);
  };

  const dotColor = dotColorFor(snapshot.status);

  return (
    <View
      pointerEvents="box-none"
      style={[styles.overlay, { paddingTop: Math.max(insets.top + 4, 10) }]}
    >
      {expanded ? (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => setExpanded(false)}
          accessibilityLabel="Collapse Dynamic Island"
        />
      ) : null}

      <Animated.View
        entering={FadeIn.duration(180)}
        exiting={FadeOut.duration(150)}
        layout={LinearTransition.springify().damping(18).stiffness(210)}
        style={[styles.pill, expanded ? styles.pillExpanded : styles.pillCompact]}
      >
        <Pressable
          style={styles.headerRow}
          onPress={() => setExpanded((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={`PulseCode Dynamic Island: ${snapshot.headline}`}
        >
          <Animated.View
            style={[
              styles.dot,
              { backgroundColor: dotColor },
              dotAnimStyle,
            ]}
          />
          <View style={styles.headerText}>
            <Text style={styles.headline} numberOfLines={1}>
              {snapshot.headline}
            </Text>
            {expanded ? (
              <Text style={styles.subline} numberOfLines={1}>
                {snapshot.subline}
              </Text>
            ) : null}
          </View>
          {snapshot.approvalCount > 0 ? (
            <View style={[styles.badge, styles.badgeAmber]}>
              <Text style={styles.badgeText}>{snapshot.approvalCount}</Text>
            </View>
          ) : snapshot.runningCount > 0 ? (
            <View style={[styles.badge, styles.badgeGreen]}>
              <Text style={styles.badgeText}>{snapshot.runningCount}</Text>
            </View>
          ) : null}
        </Pressable>

        {expanded ? (
          <View style={styles.body}>
            {snapshot.pendingApproval ? (
              <View style={styles.approvalBox}>
                <Text style={styles.approvalLabel}>TOOL APPROVAL</Text>
                <Text style={styles.approvalCommand} numberOfLines={2}>
                  {snapshot.pendingApproval.command}
                </Text>
                <View style={styles.approvalActions}>
                  <Pressable
                    style={[styles.actionBtn, styles.allowBtn]}
                    onPress={() => {
                      const target = snapshot.pendingApproval;
                      setExpanded(false);
                      if (target) onAllowApproval(target);
                    }}
                  >
                    <Text style={styles.allowText}>Allow</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.actionBtn, styles.denyBtn]}
                    onPress={() => {
                      const target = snapshot.pendingApproval;
                      setExpanded(false);
                      if (target) onDenyApproval(target);
                    }}
                  >
                    <Text style={styles.denyText}>Deny</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {snapshot.activeSessions.length > 0 ? (
              <View style={styles.sessionList}>
                {snapshot.activeSessions.slice(0, 3).map((item) => (
                  <Pressable
                    key={item.id}
                    style={styles.sessionRow}
                    onPress={() => {
                      setExpanded(false);
                      onOpenSession(item);
                    }}
                  >
                    <View style={styles.sessionInfo}>
                      <Text style={styles.sessionTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      {item.projectName ? (
                        <Text style={styles.sessionMeta} numberOfLines={1}>
                          {item.projectName} · {item.statusText}
                        </Text>
                      ) : (
                        <Text style={styles.sessionMeta} numberOfLines={1}>
                          {item.statusText}
                        </Text>
                      )}
                    </View>
                    <Text style={styles.openLink}>Open</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}

            <View style={styles.promptRow}>
              <TextInput
                value={prompt}
                onChangeText={setPrompt}
                placeholder={
                  snapshot.primarySession
                    ? `Message ${snapshot.primarySession.title}...`
                    : "Quick prompt..."
                }
                placeholderTextColor="#71717A"
                style={styles.promptInput}
                returnKeyType="send"
                onSubmitEditing={submitPrompt}
              />
              <Pressable
                style={[
                  styles.sendBtn,
                  !prompt.trim() && styles.sendBtnDisabled,
                ]}
                onPress={submitPrompt}
                disabled={!prompt.trim()}
              >
                <Text style={styles.sendText}>Send</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 100,
    alignItems: "center",
    justifyContent: "flex-start",
  },
  pill: {
    backgroundColor: "#0B0D12",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.14)",
    shadowColor: "#000000",
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
    overflow: "hidden",
  },
  pillCompact: {
    borderRadius: 999,
    minWidth: 148,
    maxWidth: 260,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  pillExpanded: {
    borderRadius: 24,
    width: "92%",
    maxWidth: 400,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  headerText: {
    flex: 1,
  },
  headline: {
    color: "#F4F4F5",
    fontSize: 13,
    fontWeight: "600",
  },
  subline: {
    color: "#A1A1AA",
    fontSize: 11,
    marginTop: 1,
  },
  badge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeAmber: {
    backgroundColor: "rgba(245, 158, 11, 0.22)",
  },
  badgeGreen: {
    backgroundColor: "rgba(34, 197, 94, 0.22)",
  },
  badgeText: {
    color: "#F4F4F5",
    fontSize: 11,
    fontWeight: "700",
  },
  body: {
    marginTop: 10,
    gap: 10,
  },
  approvalBox: {
    backgroundColor: "rgba(245, 158, 11, 0.08)",
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(245, 158, 11, 0.3)",
    padding: 10,
    gap: 6,
  },
  approvalLabel: {
    color: "#FBBF24",
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
  approvalCommand: {
    color: "#F4F4F5",
    fontSize: 12,
    lineHeight: 16,
  },
  approvalActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 2,
  },
  actionBtn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 7,
    alignItems: "center",
  },
  allowBtn: {
    backgroundColor: "#22C55E",
  },
  denyBtn: {
    backgroundColor: "rgba(239, 68, 68, 0.18)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(239, 68, 68, 0.45)",
  },
  allowText: {
    color: "#052E16",
    fontSize: 12,
    fontWeight: "700",
  },
  denyText: {
    color: "#FCA5A5",
    fontSize: 12,
    fontWeight: "700",
  },
  sessionList: {
    gap: 6,
  },
  sessionRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.05)",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  sessionInfo: {
    flex: 1,
  },
  sessionTitle: {
    color: "#F4F4F5",
    fontSize: 12,
    fontWeight: "600",
  },
  sessionMeta: {
    color: "#A1A1AA",
    fontSize: 11,
    marginTop: 1,
  },
  openLink: {
    color: "#38BDF8",
    fontSize: 12,
    fontWeight: "600",
  },
  promptRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 12,
    paddingLeft: 10,
    paddingRight: 4,
    paddingVertical: 4,
  },
  promptInput: {
    flex: 1,
    color: "#F4F4F5",
    fontSize: 12,
    paddingVertical: 4,
  },
  sendBtn: {
    backgroundColor: "#F4F4F5",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  sendBtnDisabled: {
    opacity: 0.35,
  },
  sendText: {
    color: "#09090B",
    fontSize: 11,
    fontWeight: "700",
  },
});
