// Text that always uses the bundled Inter font, so the app looks the same whatever system font the
// phone uses (OEMs like Infinix ship decorative defaults). Android can't pick weights of a custom
// font from fontWeight, so we map fontWeight → the matching Inter file name.
import { StyleSheet, Text as RNText, type TextProps, type TextStyle } from 'react-native';

const FAMILY: Record<string, string> = {
  '100': 'Inter_400Regular',
  '200': 'Inter_400Regular',
  '300': 'Inter_400Regular',
  '400': 'Inter_400Regular',
  normal: 'Inter_400Regular',
  '500': 'Inter_500Medium',
  '600': 'Inter_600SemiBold',
  '700': 'Inter_700Bold',
  bold: 'Inter_700Bold',
  '800': 'Inter_800ExtraBold',
  '900': 'Inter_800ExtraBold',
};

export function Text({ style, ...rest }: TextProps) {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  if (flat.fontFamily === 'monospace') return <RNText style={style} {...rest} />;
  const { fontWeight, ...other } = flat;
  return <RNText style={[other, { fontFamily: FAMILY[String(fontWeight ?? '400')] ?? 'Inter_400Regular' }]} {...rest} />;
}
