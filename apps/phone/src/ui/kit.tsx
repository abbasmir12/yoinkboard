// Small set of UI primitives shared by all phone screens.
import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from './text';
import { Icon, type IconName } from './icon';
import { C, R } from './theme';

export const tap = () => void Haptics.selectionAsync().catch(() => {});

export function Button(p: {
  title: string;
  icon?: IconName;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const v = p.variant ?? 'primary';
  const fg = v === 'primary' ? C.bg : v === 'danger' ? C.bad : v === 'ghost' ? C.muted : C.text;
  return (
    <Pressable
      disabled={p.disabled || p.busy}
      onPress={() => {
        tap();
        p.onPress();
      }}
      style={({ pressed }) => [s.btn, s[v], (p.disabled || p.busy) && s.disabled, pressed && s.pressed, p.style]}>
      {p.busy ? <ActivityIndicator size="small" color={fg} /> : p.icon ? <Icon name={p.icon} size={18} color={fg} strokeWidth={2} /> : null}
      <Text style={[s.btnText, { color: fg }]}>{p.title}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function SectionLabel({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <View style={s.sectionRow}>
      <Text style={s.section}>{children}</Text>
      {right}
    </View>
  );
}

export function Row(p: { icon: IconName; title: string; desc?: string; right?: ReactNode; onPress?: () => void; first?: boolean }) {
  const body = (
    <View style={[s.row, !p.first && s.rowLine]}>
      <View style={s.rowIcon}>
        <Icon name={p.icon} size={17} color={C.text2} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.rowTitle}>{p.title}</Text>
        {p.desc ? <Text style={s.rowDesc}>{p.desc}</Text> : null}
      </View>
      {p.right ?? (p.onPress ? <Icon name="chevronRight" size={16} color={C.muted} /> : null)}
    </View>
  );
  return p.onPress ? (
    <Pressable onPress={p.onPress} style={({ pressed }) => pressed && { backgroundColor: C.surface2 }}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

export function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Switch
      value={value}
      onValueChange={(v) => {
        tap();
        onChange(v);
      }}
      trackColor={{ true: C.accent, false: C.surface3 }}
      thumbColor={value ? '#FFFFFF' : C.text2}
      ios_backgroundColor={C.surface3}
    />
  );
}

export function Pill({ icon, label, color = C.text2 }: { icon?: IconName; label: string; color?: string }) {
  return (
    <View style={s.pill}>
      {icon ? <Icon name={icon} size={13} color={color} strokeWidth={2} /> : null}
      <Text style={[s.pillText, { color }]}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 13, paddingVertical: 14, paddingHorizontal: 16 },
  primary: { backgroundColor: C.text },
  secondary: { backgroundColor: C.surface3, borderWidth: 1, borderColor: C.line },
  ghost: { backgroundColor: 'transparent', paddingVertical: 10 },
  danger: { backgroundColor: 'transparent', paddingVertical: 10 },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
  btnText: { fontSize: 16, fontWeight: '700', letterSpacing: -0.1 },
  card: { backgroundColor: C.surface, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, overflow: 'hidden' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 8, paddingHorizontal: 4 },
  section: { color: C.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 13 },
  rowLine: { borderTopWidth: 1, borderTopColor: C.line },
  rowIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: C.surface3, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { color: C.text, fontSize: 15, fontWeight: '600' },
  rowDesc: { color: C.muted, fontSize: 13, marginTop: 2, lineHeight: 18 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: C.surface2, borderWidth: 1, borderColor: C.line },
  pillText: { fontSize: 12.5, fontWeight: '600' },
});
