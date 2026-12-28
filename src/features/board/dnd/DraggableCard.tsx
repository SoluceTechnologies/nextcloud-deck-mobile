import { useRef } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Reanimated, { runOnJS, useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { useSettingsStore } from '@/stores/settingsStore';
import { haptic } from '@/utils/haptics';
import { CardTile, type CardTileData } from '../components/CardTile';
import { useDrag } from './DragContext';
import { targetAt, tileShift, type DragTarget } from './dragController';

const LONG_PRESS_MS = 350;
const ACTIVE_OPACITY = 0.4;
export const SHIFT_MS = 150;

export type DraggableCardProps = {
  data: CardTileData;
  stackId: string;
  gap: number;
  onPress: () => void;
  onToggleDone?: () => void;
  onDelete?: () => void;
  tinted?: boolean;
};

export function DraggableCard({ data, stackId, gap, onPress, onToggleDone, onDelete, tinted }: DraggableCardProps) {
  const cardId = data.card.id;
  const viewRef = useRef<View>(null);
  const { activeId, x, y, originX, originY, width, startX, startY, target, frame, setActiveData, onDrop, enabled } =
    useDrag();
  const reduceMotion = useSettingsStore((s) => s.reduceMotion);

  function begin() {
    haptic();
    viewRef.current?.measureInWindow?.((winX, winY, winWidth) => {
      originX.value = winX;
      originY.value = winY;
      width.value = winWidth;
      if (activeId.value === cardId) {
        setActiveData(data);
      }
    });
  }

  function finish(dropTarget: DragTarget | null) {
    if (dropTarget) {
      onDrop({ cardId, fromStackId: stackId, toStackId: dropTarget.stackId, index: dropTarget.index });
    }
    haptic();
    setActiveData(null);
  }

  const gesture = Gesture.Pan()
    .activateAfterLongPress(LONG_PRESS_MS)
    .enabled(enabled)
    .withTestId(`drag-${cardId}`)
    .onStart((e) => {
      'worklet';
      activeId.value = cardId;
      target.value = null;
      x.value = e.absoluteX;
      y.value = e.absoluteY;
      startX.value = e.absoluteX;
      startY.value = e.absoluteY;
      runOnJS(begin)();
    })
    .onUpdate((e) => {
      'worklet';
      x.value = e.absoluteX;
      y.value = e.absoluteY;
      target.value = targetAt(e.absoluteX, e.absoluteY, cardId, frame.value);
    })
    .onFinalize(() => {
      'worklet';
      if (activeId.value !== cardId) return;
      const t = target.value;
      target.value = null;
      activeId.value = null;
      runOnJS(finish)(t);
    });

  const style = useAnimatedStyle(() => {
    const shift = tileShift(cardId, stackId, activeId.value, target.value, frame.value, gap);
    return {
      opacity: activeId.value === cardId ? ACTIVE_OPACITY : 1,
      transform: [
        { translateY: target.value === null || reduceMotion ? shift : withTiming(shift, { duration: SHIFT_MS }) },
      ],
    };
  });

  return (
    <GestureDetector gesture={gesture}>
      <Reanimated.View ref={viewRef} style={style}>
        <CardTile data={data} onPress={onPress} onToggleDone={onToggleDone} onDelete={onDelete} tinted={tinted} />
      </Reanimated.View>
    </GestureDetector>
  );
}
