import { View } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { FontReady, Text } from '@/components/ui/app-text';
import { Colors, Type } from '@/constants/theme';

function luminance(hex: string) {
  const channels = [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

it.each(['light', 'dark'] as const)('keeps small labels and status badges legible in %s', mode => {
  const theme = Colors[mode];
  for (const [text, fill] of [
    [theme.textSecondary, theme.surface], [theme.textMuted, theme.surfaceElevated],
    [theme.tabIconDefault, theme.tabBarBackground], [theme.tabIconSelected, theme.tabBarBackground],
    [theme.positive, theme.positiveBg], [theme.negative, theme.negativeBg],
    [theme.onAccent, theme.positive], [theme.onAccent, theme.negative], [theme.onAccent, theme.tint],
    [theme.warning, theme.warningBg], [theme.info, theme.infoBg],
  ]) {
    const a = luminance(text);
    const b = luminance(fill);
    expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5);
  }
});

it('uses Inter after load without overriding numeric styles or explicit code fonts', () => {
  const price = <Text style={[Type.symbol, Type.digits]}>₺1.234,56</Text>;
  const view = render(<View>{price}</View>);
  expect(screen.getByText('₺1.234,56')).toHaveStyle({ fontWeight: '600' });
  view.rerender(<View><FontReady.Provider value={true}>
    {price}
    <Text style={{ fontFamily: 'monospace' }}>kod</Text>
  </FontReady.Provider></View>);
  expect(screen.getByText('₺1.234,56')).toHaveStyle({ fontFamily: 'InterSemiBold', fontVariant: ['tabular-nums'] });
  expect(screen.getByText('kod')).toHaveStyle({ fontFamily: 'monospace' });
});
