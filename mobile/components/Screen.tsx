import type { PropsWithChildren, ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type ScrollViewProps, type TextInputProps,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export const palette = {
  canvas: '#f4f7f4',
  surface: '#fff',
  ink: '#14231c',
  muted: '#516359',
  outline: '#d7e2da',
  primary: '#17543e',
  tint: '#e4f3ea',
  hero: '#123429',
  heroText: '#ecfaef',
  lime: '#d4f6ac',
  error: '#8a2e27',
  errorBg: '#fae9e7',
  caution: '#694b18',
  cautionBg: '#fbf0d9',
};

type IconName = keyof typeof Ionicons.glyphMap;

export function Screen({ children, contentContainerStyle, ...props }: ScrollViewProps) {
  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={[ui.screenContent, contentContainerStyle]}
      keyboardShouldPersistTaps="handled"
      {...props}
    >
      {children}
    </ScrollView>
  );
}

export function Heading({ title, detail }: { title: string; detail?: string }) {
  return (
    <View style={ui.heading}>
      <Text accessibilityRole="header" style={ui.title}>{title}</Text>
      {detail && <Text style={ui.body}>{detail}</Text>}
    </View>
  );
}

export function Card({ title, children }: PropsWithChildren<{ title?: string }>) {
  return (
    <View style={ui.card}>
      {title && <Text accessibilityRole="header" style={ui.cardTitle}>{title}</Text>}
      {children}
    </View>
  );
}

export function Action({
  label, onPress, icon, secondary = false, disabled = false,
}: {
  label: string;
  onPress: () => void;
  icon?: IconName;
  secondary?: boolean;
  disabled?: boolean;
}) {
  const color = secondary ? palette.primary : palette.surface;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        ui.action, secondary && ui.secondary, disabled && ui.disabled, pressed && ui.pressed,
      ]}
    >
      {icon && <Ionicons name={icon} color={color} size={18} />}
      <Text style={[ui.actionText, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, selected = false, onPress, disabled = false }: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [ui.chip, selected && ui.chipSelected, disabled && ui.disabled, pressed && ui.pressed]}
    >
      <Text style={ui.chipText}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, style, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={ui.field}>
      <Text style={ui.label}>{label}</Text>
      <TextInput
        {...props}
        accessibilityLabel={label}
        placeholderTextColor={palette.muted}
        style={[ui.input, props.multiline && ui.multiline, style]}
      />
    </View>
  );
}

export function Notice({ children, tone = 'info' }: PropsWithChildren<{ tone?: 'info' | 'warning' | 'error' }>) {
  const backgroundColor = tone === 'error' ? palette.errorBg : tone === 'warning' ? palette.cautionBg : palette.tint;
  const color = tone === 'error' ? palette.error : tone === 'warning' ? palette.caution : palette.primary;
  return (
    <View accessibilityLiveRegion="polite" style={[ui.notice, { backgroundColor }]}>
      <Text style={[ui.body, { color }]}>{children}</Text>
    </View>
  );
}

export function LoadState({ label, error, onRetry }: { label: string; error: string; onRetry: () => void }) {
  return error ? (
    <Card title={label}>
      <Notice tone="error">{error}</Notice>
      <Action label="Try again" secondary onPress={onRetry} />
    </Card>
  ) : (
    <View style={ui.loading} accessibilityLiveRegion="polite">
      <ActivityIndicator color={palette.primary} />
      <Text style={ui.body}>{label}</Text>
    </View>
  );
}

export function TextRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={ui.field}>
      <Text style={ui.label}>{label}</Text>
      <Text style={ui.body}>{children}</Text>
    </View>
  );
}

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.canvas },
  screenContent: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 32, gap: 16, width: '100%', maxWidth: 640, alignSelf: 'center' },
  heading: { gap: 6 },
  title: { color: palette.ink, fontSize: 31, fontWeight: '800', letterSpacing: -1.1 },
  body: { color: palette.muted, fontSize: 15, lineHeight: 22 },
  card: { gap: 12, padding: 16, backgroundColor: palette.surface, borderColor: palette.outline, borderWidth: 1, borderRadius: 16 },
  cardTitle: { color: palette.ink, fontWeight: '700', fontSize: 19, letterSpacing: -0.35 },
  action: { minHeight: 48, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: palette.primary },
  actionText: { fontSize: 15, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  secondary: { backgroundColor: palette.tint },
  disabled: { opacity: 0.48 },
  pressed: { opacity: 0.76 },
  chip: { minHeight: 44, borderRadius: 11, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: palette.outline, backgroundColor: palette.surface },
  chipSelected: { backgroundColor: palette.tint, borderColor: palette.primary },
  chipText: { color: palette.primary, fontWeight: '600', fontSize: 13 },
  field: { gap: 6 },
  label: { fontSize: 14, color: palette.ink, fontWeight: '700' },
  input: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: palette.surface, color: palette.ink, fontSize: 16, borderWidth: 1, borderColor: palette.outline, borderRadius: 12 },
  multiline: { minHeight: 114, textAlignVertical: 'top' },
  notice: { padding: 12, borderRadius: 11 },
  loading: { minHeight: 120, gap: 12, alignItems: 'center', justifyContent: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});

