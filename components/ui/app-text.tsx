import { createContext, useContext } from 'react';
import { StyleSheet, Text as NativeText, type TextProps } from 'react-native';

export const FontReady = createContext(false);

export function Text({ style, ...props }: TextProps) {
  const ready = useContext(FontReady);
  const flat = StyleSheet.flatten(style);
  if (!ready || flat?.fontFamily) return <NativeText {...props} style={style} />;

  const weight = flat?.fontWeight === 'bold' ? 700 : Number(flat?.fontWeight);
  const fontFamily = weight >= 700 ? 'InterBold' : weight >= 600 ? 'InterSemiBold'
    : weight >= 500 ? 'InterMedium' : 'InterRegular';
  return <NativeText {...props} style={[style, { fontFamily, fontWeight: 'normal' }]} />;
}
