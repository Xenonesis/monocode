import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import { AdaptiveBottomSheet } from "@/ui/AdaptiveBottomSheet";
import { Icon } from "@/ui/Icon";
import { radii, themedStyles, useColors, withAlpha } from "@/ui/theme";
import { useConnection, type PulseSummary } from "./ConnectionProvider";

type PulsesSheetProps = {
  isPresented: boolean;
  onDismiss: () => void;
};

export function PulsesSheet({ isPresented, onDismiss }: PulsesSheetProps) {
  const colors = useColors();
  const styles = useStyles();
  const { catalog, command } = useConnection();
  const [pulses, setPulses] = useState<PulseSummary[]>(catalog.pulses ?? []);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [draftByPulse, setDraftByPulse] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const loadPulses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await command<PulseSummary[] | { pulses?: PulseSummary[] }>("pulses.list", {});
      const list = Array.isArray(res) ? res : res?.pulses ?? [];
      setPulses(list);
    } catch (reason) {
      setPulses(catalog.pulses ?? []);
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  }, [catalog.pulses, command]);

  useEffect(() => {
    if (!isPresented) return;
    void loadPulses();
  }, [isPresented, loadPulses]);

  const sendAction = async (
    pulse: PulseSummary,
    action: "respond" | "steer" | "stop",
  ) => {
    const id = pulse.pulseId ?? pulse.id;
    if (!id) return;
    const text = (draftByPulse[id] ?? "").trim();
    if ((action === "respond" || action === "steer") && !text) return;
    setBusyId(id);
    setError(null);
    try {
      if (action === "stop") {
        await command("pulses.stop", { pulseId: id });
      } else if (action === "respond") {
        await command("pulses.respond", { pulseId: id, response: text });
      } else {
        await command("pulses.steer", { pulseId: id, message: text });
      }
      if (action !== "stop") {
        setDraftByPulse((prev) => ({ ...prev, [id]: "" }));
      }
      await loadPulses();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdaptiveBottomSheet isPresented={isPresented} onDismiss={onDismiss} height={460}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Pulses</Text>
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh pulses"
              onPress={() => void loadPulses()}
              style={styles.iconBtn}
            >
              <Icon name="refresh" size={18} color={colors.muted} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close pulses"
              onPress={onDismiss}
              style={styles.iconBtn}
            >
              <Icon name="close" size={18} color={colors.muted} />
            </Pressable>
          </View>
        </View>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        {loading && pulses.length === 0 ? (
          <View style={styles.emptyBox}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : pulses.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>No active Pulses running right now.</Text>
          </View>
        ) : (
          <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
            {pulses.map((pulse, idx) => {
              const id = pulse.pulseId ?? pulse.id ?? `pulse-${idx}`;
              const status = pulse.status ?? "running";
              const waiting = status === "waiting" || Boolean(pulse.question);
              const draft = draftByPulse[id] ?? "";
              const isBusy = busyId === id;

              return (
                <View key={id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={styles.cardTitleWrap}>
                      <Text style={styles.cardTitle} numberOfLines={1}>
                        {pulse.name || id}
                      </Text>
                      <Text style={styles.cardMeta} numberOfLines={1}>
                        {[pulse.harness, pulse.branch, pulse.role].filter(Boolean).join(" · ") || "Pulse agent"}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.badge,
                        {
                          backgroundColor: waiting
                            ? withAlpha(colors.accent, 0.16)
                            : withAlpha(colors.content, 0.08),
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.badgeText,
                          { color: waiting ? colors.accent : colors.muted },
                        ]}
                      >
                        {status}
                      </Text>
                    </View>
                  </View>

                  {pulse.question ? (
                    <Text style={styles.questionText}>{pulse.question}</Text>
                  ) : null}

                  <View style={styles.inputRow}>
                    <TextInput
                      value={draft}
                      onChangeText={(next) =>
                        setDraftByPulse((prev) => ({ ...prev, [id]: next }))
                      }
                      placeholder={waiting ? "Reply to Pulse..." : "Steer this Pulse..."}
                      placeholderTextColor={colors.muted}
                      style={styles.input}
                      editable={!isBusy}
                    />
                    <Pressable
                      accessibilityRole="button"
                      disabled={isBusy || !draft.trim()}
                      onPress={() =>
                        void sendAction(pulse, waiting ? "respond" : "steer")
                      }
                      style={[
                        styles.actionBtn,
                        {
                          backgroundColor: draft.trim()
                            ? colors.accent
                            : withAlpha(colors.muted, 0.2),
                        },
                      ]}
                    >
                      <Text style={styles.actionText}>
                        {waiting ? "Reply" : "Steer"}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isBusy}
                      onPress={() => void sendAction(pulse, "stop")}
                      style={[
                        styles.stopBtn,
                        { backgroundColor: withAlpha(colors.deletions, 0.16) },
                      ]}
                    >
                      <Text style={[styles.stopText, { color: colors.deletions }]}>
                        Stop
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </ScrollView>
        )}
      </View>
    </AdaptiveBottomSheet>
  );
}

const useStyles = themedStyles((colors) => ({
  container: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 20,
    gap: 12,
    maxHeight: 520,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: {
    fontSize: 18,
    fontWeight: "600",
    color: colors.content,
  },
  headerActions: {
    flexDirection: "row",
    gap: 8,
  },
  iconBtn: {
    padding: 6,
  },
  errorText: {
    fontSize: 13,
    color: colors.deletions,
  },
  emptyBox: {
    paddingVertical: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: {
    fontSize: 14,
    color: colors.muted,
  },
  list: {
    maxHeight: 400,
  },
  listContent: {
    gap: 10,
    paddingBottom: 8,
  },
  card: {
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: withAlpha(colors.content, 0.1),
    padding: 12,
    gap: 8,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  cardTitleWrap: {
    flex: 1,
    gap: 2,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: colors.content,
  },
  cardMeta: {
    fontSize: 12,
    color: colors.muted,
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "600",
    textTransform: "uppercase",
  },
  questionText: {
    fontSize: 13,
    color: colors.content,
    lineHeight: 18,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  input: {
    flex: 1,
    fontSize: 13,
    color: colors.content,
    borderWidth: 1,
    borderColor: withAlpha(colors.content, 0.14),
    borderRadius: radii.row,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  actionBtn: {
    borderRadius: radii.row,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  actionText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#ffffff",
  },
  stopBtn: {
    borderRadius: radii.row,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  stopText: {
    fontSize: 12,
    fontWeight: "600",
  },
}));
