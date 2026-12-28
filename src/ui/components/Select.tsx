import { useRef, useState, type ReactNode } from 'react';
import {
  View, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, type GestureResponderEvent,
} from 'react-native';
import { ChevronUp, ChevronDown, Check } from 'lucide-react-native';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useTheme } from 'expo-router';

import Typography from './Typography';
import AnimatedPressable from './AnimatedPressable';
import Spinner from './Spinner';

const LIQUID_GLASS = isLiquidGlassAvailable();

export interface SelectOption<T> {
  value: T;
  label: string;
  leading?: (size: number) => ReactNode;
  hint?: string;
  description?: string;
}

interface SelectProps<T> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  variant?: 'row' | 'icon';
  icon?: (color: string) => ReactNode;
  glass?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
  disabled?: boolean;
  trigger?: ReactNode;
  menuWidth?: number;
  changeAfterClose?: boolean;
  footer?: (close: () => void) => ReactNode;
}

const ROW_HEIGHT = 58;
const MAX_VISIBLE = 5;
const MAX_LIST_HEIGHT = ROW_HEIGHT * MAX_VISIBLE;
const ICON_DROPDOWN_WIDTH = 240;
const MENU_MARGIN = 48;

type Anchor = { x: number; y: number; width: number; height: number };

function sheetOffset(event?: GestureResponderEvent): { x: number; y: number } {
  const touch = event?.nativeEvent as Partial<Record<'pageX' | 'pageY' | 'screenX' | 'screenY', number>> | undefined;
  if (Platform.OS !== 'ios' || touch?.screenX === undefined || touch.screenY === undefined) return { x: 0, y: 0 };
  return { x: touch.screenX - (touch.pageX ?? 0), y: touch.screenY - (touch.pageY ?? 0) };
}

function Select<T>({
  value, options, onChange, variant = 'row', icon, glass = false, busy, accessibilityLabel, disabled,
  trigger, footer, menuWidth, changeAfterClose = false,
}: SelectProps<T>) {
  const { colors } = useTheme();
  const onGlass = glass && LIQUID_GLASS;
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const triggerRef = useRef<View>(null);
  const pending = useRef<(() => void) | null>(null);
  const { height: screenH, width: screenW } = useWindowDimensions();

  const active = options.find((o) => o.value === value) ?? options[0];

  function toggle(event?: GestureResponderEvent) {
    const offset = sheetOffset(event);
    triggerRef.current?.measureInWindow?.((x, y, width, height) =>
      setAnchor({ x: x + offset.x, y: y + offset.y, width, height }),
    );
    setOpen((v) => !v);
  }

  function select(next: T) {
    setOpen(false);
    if (next === value) return;
    if (changeAfterClose && Platform.OS === 'ios') pending.current = () => onChange(next);
    else onChange(next);
  }

  function runPending() {
    const run = pending.current;
    pending.current = null;
    run?.();
  }

  const a = anchor;
  let dropdownPos: Record<string, number>;
  if (!a) {
    dropdownPos = { top: 120, left: 16, right: 16 };
  } else if (variant === 'icon') {
    dropdownPos = { top: a.y + a.height + 8, left: Math.max(8, a.x + a.width - ICON_DROPDOWN_WIDTH), width: ICON_DROPDOWN_WIDTH };
  } else if (menuWidth) {
    const menuHeight = Math.min(options.length * ROW_HEIGHT, MAX_LIST_HEIGHT);
    const openUp = a.y + a.height + menuHeight + MENU_MARGIN > screenH;
    dropdownPos = {
      ...(openUp ? { bottom: screenH - a.y + 8 } : { top: a.y + a.height + 8 }),
      left: Math.max(8, Math.min(a.x, screenW - menuWidth - 8)),
      width: menuWidth,
    };
  } else {
    const openUp = a.y + a.height + MAX_LIST_HEIGHT + 8 > screenH;
    dropdownPos = openUp
      ? { bottom: screenH - a.y + 8, left: a.x, width: a.width }
      : { top: a.y + a.height + 8, left: a.x, width: a.width };
  }

  return (
    <View>
      <View ref={triggerRef} collapsable={false}>
        {trigger ? (
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityState={{ expanded: open, disabled }}
            disabled={disabled}
            hitSlop={10}
            onPress={toggle}
          >
            {trigger}
          </AnimatedPressable>
        ) : variant === 'icon' ? (
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityState={{ expanded: open }}
            hitSlop={10}
            onPress={toggle}
          >
            <View
              style={[
                styles.iconButton,
                {
                  backgroundColor: onGlass ? 'transparent' : colors.surface,
                  borderWidth: onGlass ? 0 : 1.5,
                  borderColor: colors.border,
                },
              ]}
            >
              {onGlass && (
                <GlassView glassEffectStyle="regular" isInteractive style={[StyleSheet.absoluteFill, styles.iconGlass]} />
              )}
              {busy ? <Spinner size="small" color="secondary" /> : icon?.(colors.text)}
            </View>
          </AnimatedPressable>
        ) : (
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityState={{ expanded: open, disabled }}
            disabled={disabled}
            style={[
              styles.trigger,
              { backgroundColor: colors.surface, borderColor: open ? colors.primary : colors.border },
            ]}
            onPress={toggle}
          >
            {active?.leading?.(26)}
            <Typography variant="body1" color="text" nowrap style={active?.leading ? styles.name : undefined}>
              {active?.label ?? ''}
            </Typography>
            {active?.hint ? (
              <Typography color={colors.textTertiary} weight="400" style={styles.hint}>{active.hint}</Typography>
            ) : null}
            <View style={styles.spacer} />
            {busy
              ? <Spinner size="small" />
              : open
                ? <ChevronUp size={20} color={colors.textTertiary} />
                : <ChevronDown size={20} color={colors.textTertiary} />}
          </AnimatedPressable>
        )}
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} onDismiss={runPending}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
        <View style={[styles.dropdown, dropdownPos, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <ScrollView style={{ maxHeight: MAX_LIST_HEIGHT }} bounces={false}>
            {options.map((option, i) => (
              <AnimatedPressable
                key={String(option.value)}
                accessibilityRole="button"
                accessibilityState={{ selected: option.value === value }}
                style={[
                  styles.option,
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                ]}
                onPress={() => select(option.value)}
              >
                {option.leading?.(30)}
                <View style={[styles.optionBody, option.leading && styles.optionBodyIndent]}>
                  <View style={styles.optionMain}>
                    <Typography variant="body1" color="text">
                      {option.label}
                    </Typography>
                    {option.hint ? (
                      <Typography color={colors.textTertiary} weight="400" style={styles.hint}>{option.hint}</Typography>
                    ) : null}
                  </View>
                  {option.description ? (
                    <Typography variant="caption" color="secondary" nowrap style={styles.optionDesc}>
                      {option.description}
                    </Typography>
                  ) : null}
                </View>
                {option.value === value && <Check size={20} color={colors.primary} />}
              </AnimatedPressable>
            ))}
          </ScrollView>
          {footer ? (
            <View style={[styles.footer, { borderTopColor: colors.border }]}>
              {footer(() => setOpen(false))}
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  iconGlass: { borderRadius: 20 },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  dropdown: {
    position: 'absolute',
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  name: { fontSize: 16, marginLeft: 14 },
  hint: { fontSize: 15, marginLeft: 6 },
  spacer: { flex: 1 },
  optionBody: { flex: 1 },
  optionBodyIndent: { marginLeft: 14 },
  optionMain: { flexDirection: 'row', alignItems: 'center' },
  optionDesc: { marginTop: 2 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth },
});

export default Select;
