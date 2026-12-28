import React from 'react';
import { StyleSheet } from 'react-native';
import { useTheme } from 'expo-router';
import { Check } from 'lucide-react-native';

import AnimatedPressable from './AnimatedPressable';

interface CheckboxProps {
  checked?: boolean;
  onPress?: () => void;
  accessibilityLabel: string;
  testID?: string;
}

function Checkbox({ checked = false, onPress, accessibilityLabel, testID }: CheckboxProps) {
  const { colors } = useTheme();

  return (
    <AnimatedPressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled: !onPress }}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      disabled={!onPress}
      hitSlop={10}
      style={[
        styles.box,
        checked
          ? { borderColor: colors.primary, backgroundColor: colors.primary }
          : { borderColor: colors.textTertiary },
        !onPress && styles.disabled,
      ]}
    >
      {checked ? <Check size={16} color={colors.primaryText} strokeWidth={3} /> : null}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  box: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.4 },
});

export default React.memo(Checkbox);
