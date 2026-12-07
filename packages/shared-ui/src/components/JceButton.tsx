import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  ViewStyle,
} from 'react-native';
import { JCE_COLORS, JCE_RADII } from '../theme';

interface JceButtonProps {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'gold' | 'success' | 'danger' | 'outline';
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}

export const JceButton: React.FC<JceButtonProps> = ({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  style,
}) => {
  const isDisabled = disabled || loading;

  const bg =
    variant === 'gold'
      ? JCE_COLORS.gold
      : variant === 'success'
      ? JCE_COLORS.live
      : variant === 'danger'
      ? JCE_COLORS.danger
      : variant === 'outline'
      ? 'transparent'
      : JCE_COLORS.blueLight;

  const textColor =
    variant === 'gold'
      ? JCE_COLORS.navyDark
      : variant === 'outline'
      ? JCE_COLORS.blueLight
      : JCE_COLORS.white;

  return (
    <TouchableOpacity
      activeOpacity={0.82}
      onPress={onPress}
      disabled={isDisabled}
      style={[
        styles.button,
        {
          backgroundColor: bg,
          borderWidth: variant === 'outline' ? 1.5 : 0,
          borderColor: JCE_COLORS.blueLight,
          opacity: isDisabled ? 0.55 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} size="small" />
      ) : (
        <Text style={[styles.text, { color: textColor }]}>{title}</Text>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: JCE_RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  text: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
});
