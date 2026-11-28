import type { ReactNode } from 'react';
import { Pressable, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, gradient, radius } from '../lib/theme';

/** Fundo escuro de toda tela, com um brilho roxo no canto de cima. */
export function Screen({ children, center, style }: { children: ReactNode; center?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flex: 1, backgroundColor: colors.bg }, style]}>
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(139,92,246,0.22)', 'rgba(139,92,246,0)']}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 320 }}
      />
      <View style={[{ flex: 1, padding: 24, gap: 12, width: '100%', maxWidth: 560, alignSelf: 'center' }, center ? { justifyContent: 'center' } : null]}>
        {children}
      </View>
    </View>
  );
}

export const Title = ({ children }: { children: ReactNode }) => (
  <Text accessibilityRole="header" style={{ fontSize: 26, fontWeight: '700', color: colors.text }}>
    {children}
  </Text>
);

export const Body = ({ children, style, ...rest }: { children: ReactNode; style?: StyleProp<TextStyle>; accessibilityRole?: 'alert' | 'text' }) => (
  <Text {...rest} style={[{ color: colors.muted, fontSize: 15, lineHeight: 22 }, style]}>
    {children}
  </Text>
);

/** Mensagem de erro ou aviso. */
export const ErrorText = ({ children }: { children: ReactNode }) => (
  <Text accessibilityRole="alert" style={{ color: colors.danger, fontSize: 14 }}>
    {children}
  </Text>
);

export const FieldError = ({ children }: { children: ReactNode }) => <Text style={{ color: colors.danger, fontSize: 13, marginTop: -6 }}>{children}</Text>;

export function Input(props: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor={colors.muted}
      {...props}
      style={[
        {
          backgroundColor: colors.input,
          borderWidth: 1,
          borderColor: colors.cardBorder,
          borderRadius: radius.md,
          paddingHorizontal: 14,
          paddingVertical: 12,
          color: colors.text,
          fontSize: 16,
        },
        props.style,
      ]}
    />
  );
}

export function Card({ children, danger, style }: { children: ReactNode; danger?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <View
      style={[
        {
          backgroundColor: danger ? colors.dangerBg : colors.card,
          borderWidth: 1,
          borderColor: danger ? colors.dangerBorder : colors.cardBorder,
          borderRadius: radius.lg,
          padding: 16,
          gap: 6,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

interface ButtonProps {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  /** `primary` usa o degradê; `secondary` é o botão escuro com borda. */
  variant?: 'primary' | 'secondary';
}

export function Button({ title, onPress, disabled, variant = 'primary' }: ButtonProps) {
  const primary = variant === 'primary';
  const label = <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16, textAlign: 'center' }}>{title}</Text>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: disabled ? 0.5 : pressed ? 0.85 : 1, borderRadius: radius.md, overflow: 'hidden' })}
    >
      {primary ? (
        <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingVertical: 14, paddingHorizontal: 18 }}>
          {label}
        </LinearGradient>
      ) : (
        <View style={{ paddingVertical: 14, paddingHorizontal: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.cardBorder, borderRadius: radius.md }}>
          {label}
        </View>
      )}
    </Pressable>
  );
}

/** Texto de link na cor do tema (use dentro de <Link asChild> ou como estilo de <Link>). */
export const linkStyle: TextStyle = { color: '#c4a7ff', fontSize: 15, fontWeight: '600', paddingVertical: 6 };
