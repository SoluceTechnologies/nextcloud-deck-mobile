import React, { useEffect, useState } from 'react';
import { type AccessibilityActionEvent, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from 'expo-router';
import { Check, ListChecks, MessageCircle, Paperclip, Trash2 } from 'lucide-react-native';
import dayjs from 'dayjs';

import type Card from '@/database/models/Card';
import { AnimatedPressable, Avatar, Checkbox, IconButton, Typography } from '@/ui/components';
import { dueStateOf } from '@/features/card/dueState';
import { taskProgress, type TaskProgress } from '@/features/card/markdown/taskProgress';
import { TrashOpen } from './TrashOpen';

export type CardTileCard = {
  id: string;
  title: string;
  color: string | null;
  duedate: number | null;
  doneAt: number | null;
  attachmentCount: number;
  commentsCount: number;
  tasks?: TaskProgress;
};

export type CardTileData = {
  card: CardTileCard;
  labels: { id: string; title: string; color: string | null }[];
  assignees: { participant: string; displayName: string }[];
};

export function toCardTileCard(card: Card): CardTileCard {
  return {
    id: card.id,
    title: card.title,
    color: card.color ?? null,
    duedate: card.duedate ?? null,
    doneAt: card.doneAt ?? null,
    attachmentCount: card.attachmentCount,
    commentsCount: card.commentsCount,
    tasks: taskProgress(card.description ?? ''),
  };
}

type CardTileProps = {
  data: CardTileData;
  onPress: () => void;
  onToggleDone?: () => void;
  onDelete?: () => void;
  tinted?: boolean;
};

const MAX_AVATARS = 3;
const AVATAR_SIZE = 22;
export const TRASH_OPEN_MS = 3000;

function CardTileImpl({ data, onPress, onToggleDone, onDelete, tinted }: CardTileProps) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const { card, labels, assignees } = data;

  const [trashOpen, setTrashOpen] = useState(false);
  useEffect(() => {
    if (!trashOpen) return undefined;
    const id = setTimeout(() => setTrashOpen(false), TRASH_OPEN_MS);
    return () => clearTimeout(id);
  }, [trashOpen]);

  const handleTrash = () => {
    setTrashOpen(!trashOpen);
    if (trashOpen) onDelete?.();
  };

  const background = tinted ? colors.item : colors.surfaceRaised;
  const done = card.doneAt !== null;
  const title = card.title || t('card.noTitle');
  const shownAssignees = assignees.slice(0, MAX_AVATARS);
  const overflow = assignees.length - shownAssignees.length;
  const tasks = card.tasks ?? { done: 0, total: 0 };

  const dueState = dueStateOf(card.duedate, card.doneAt, Date.now());
  const dueLabel =
    dueState.kind === 'overdue' ? t('card.overdue', { count: dueState.days })
    : dueState.kind === 'today' ? t('card.dueToday')
    : dueState.kind === 'tomorrow' ? t('card.dueTomorrow')
    : dueState.kind === 'upcoming' ? t('card.dueOn', { when: dayjs(dueState.at).format('D MMM') })
    : null;

  const toggleLabel = t(done ? 'card.markNotDone' : 'card.markDone');
  const trashLabel = t(trashOpen ? 'card.confirmDelete' : 'card.menu.delete');
  const accessibilityActions = [
    ...(onToggleDone ? [{ name: 'toggleDone', label: toggleLabel }] : []),
    ...(onDelete ? [{ name: 'delete', label: trashLabel }] : []),
  ];
  const handleAccessibilityAction = ({ nativeEvent }: AccessibilityActionEvent) => {
    if (nativeEvent.actionName === 'toggleDone') onToggleDone?.();
    else if (nativeEvent.actionName === 'delete') handleTrash();
  };

  const hasFooter =
    dueLabel != null ||
    tasks.total > 0 ||
    card.attachmentCount > 0 ||
    card.commentsCount > 0 ||
    shownAssignees.length > 0;

  return (
    <AnimatedPressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ checked: done }}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={handleAccessibilityAction}
      style={[
        styles.root,
        {
          backgroundColor: tinted && card.color ? `${card.color}24` : background,
          borderColor: tinted && card.color ? 'transparent' : colors.border,
          borderRadius: radius.md,
        },
      ]}
    >
      {card.color && !tinted ? (
        <View testID="card-edge" style={[styles.edge, { backgroundColor: card.color }]} />
      ) : null}
      {onToggleDone ? (
        <View style={styles.checkbox}>
          <Checkbox
            testID={`card-toggle-${card.id}`}
            checked={done}
            accessibilityLabel={`${toggleLabel}: ${title}`}
            onPress={onToggleDone}
          />
        </View>
      ) : null}
      <View style={[styles.body, onToggleDone && styles.bodyAfterCheckbox, onDelete && styles.bodyBeforeTrash]}>
        <View style={styles.titleRow}>
          {done && !onToggleDone ? (
            <View testID="card-done-mark" style={styles.doneMark}>
              <Check size={16} color={colors.primary} strokeWidth={3} />
            </View>
          ) : null}
          <Typography variant="body1" numberOfLines={2} style={[styles.title, done && styles.titleDone]}>
            {title}
          </Typography>
        </View>

        {labels.length > 0 ? (
          <View style={styles.chipsRow}>
            {labels.map((label) => (
              <View
                key={label.id}
                testID={`label-chip-${label.id}`}
                style={[
                  styles.labelChip,
                  { backgroundColor: label.color ? `${label.color}2b` : colors.border },
                ]}
              >
                <Typography variant="caption" weight="500" numberOfLines={1} style={styles.labelText}>
                  {label.title}
                </Typography>
              </View>
            ))}
          </View>
        ) : null}

        {hasFooter ? (
          <View style={styles.footer}>
            {dueLabel != null ? (
              <Typography
                testID="card-due"
                variant="caption"
                color={dueState.kind === 'overdue' ? 'danger' : 'secondary'}
                style={styles.meta}
              >
                {dueLabel}
              </Typography>
            ) : null}
            {tasks.total > 0 ? (
              <View testID="card-tasks" style={styles.counter}>
                <ListChecks size={14} color={colors.textSecondary} />
                <Typography variant="caption" color="secondary" style={styles.meta}>
                  {`${tasks.done}/${tasks.total}`}
                </Typography>
              </View>
            ) : null}
            {card.attachmentCount > 0 ? (
              <View testID="card-attachments" style={styles.counter}>
                <Paperclip size={14} color={colors.textSecondary} />
                <Typography variant="caption" color="secondary" style={styles.meta}>
                  {String(card.attachmentCount)}
                </Typography>
              </View>
            ) : null}
            {card.commentsCount > 0 ? (
              <View testID="card-comments" style={styles.counter}>
                <MessageCircle size={14} color={colors.textSecondary} />
                <Typography variant="caption" color="secondary" style={styles.meta}>
                  {String(card.commentsCount)}
                </Typography>
              </View>
            ) : null}
            <View style={styles.spacer} />
            {shownAssignees.map((assignee, index) => (
              <View
                key={assignee.participant}
                style={[styles.avatarWrap, index > 0 && styles.avatarOverlap, { borderColor: background }]}
              >
                <Avatar name={assignee.displayName} size={AVATAR_SIZE} />
              </View>
            ))}
            {overflow > 0 ? (
              <View
                style={[
                  styles.avatarWrap,
                  styles.avatarOverlap,
                  styles.overflowBadge,
                  { borderColor: background, backgroundColor: colors.border },
                ]}
              >
                <Typography variant="caption" color="secondary" style={styles.overflowText}>{`+${overflow}`}</Typography>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
      {onDelete ? (
        <View style={onToggleDone && styles.trashAfterCheckbox}>
          <IconButton
            testID={`card-trash-${card.id}`}
            variant="plain"
            accessibilityLabel={`${trashLabel}: ${title}`}
            onPress={handleTrash}
          >
            {trashOpen ? (
              <TrashOpen size={18} color={colors.danger} />
            ) : (
              <Trash2 size={18} color={colors.textTertiary} />
            )}
          </IconButton>
        </View>
      ) : null}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  edge: { width: 4, alignSelf: 'stretch' },
  checkbox: { paddingLeft: 12, paddingTop: 12 },
  body: { flex: 1, padding: 12, gap: 8 },
  bodyAfterCheckbox: { paddingTop: 14 },
  bodyBeforeTrash: { paddingRight: 0 },
  trashAfterCheckbox: { paddingTop: 2 },
  titleRow: { flexDirection: 'row', gap: 6 },
  title: { flexShrink: 1 },
  titleDone: { opacity: 0.5, textDecorationLine: 'line-through' },
  doneMark: { height: 20, justifyContent: 'center' },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  labelChip: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  labelText: { fontSize: 13, lineHeight: 17 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: AVATAR_SIZE + 2 },
  meta: { fontSize: 13, lineHeight: 17 },
  counter: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  spacer: { flex: 1 },
  avatarWrap: { borderRadius: AVATAR_SIZE, borderWidth: 2 },
  avatarOverlap: { marginLeft: -20 },
  overflowBadge: { width: AVATAR_SIZE + 4, height: AVATAR_SIZE + 4, alignItems: 'center', justifyContent: 'center' },
  overflowText: { fontSize: 11, lineHeight: 14 },
});

function sameLabels(a: CardTileData['labels'], b: CardTileData['labels']) {
  if (a.length !== b.length) return false;
  return a.every((label, i) => label.id === b[i].id && label.title === b[i].title && label.color === b[i].color);
}

function sameAssignees(a: CardTileData['assignees'], b: CardTileData['assignees']) {
  if (a.length !== b.length) return false;
  return a.every(
    (assignee, i) => assignee.participant === b[i].participant && assignee.displayName === b[i].displayName,
  );
}

function areEqual(prev: CardTileProps, next: CardTileProps) {
  if (
    prev.onPress !== next.onPress ||
    prev.onToggleDone !== next.onToggleDone ||
    prev.onDelete !== next.onDelete ||
    prev.tinted !== next.tinted
  ) {
    return false;
  }

  const a = prev.data.card;
  const b = next.data.card;
  if (
    a.id !== b.id ||
    a.title !== b.title ||
    a.color !== b.color ||
    a.duedate !== b.duedate ||
    a.doneAt !== b.doneAt ||
    a.attachmentCount !== b.attachmentCount ||
    a.commentsCount !== b.commentsCount ||
    a.tasks?.done !== b.tasks?.done ||
    a.tasks?.total !== b.tasks?.total
  ) {
    return false;
  }

  return sameLabels(prev.data.labels, next.data.labels) && sameAssignees(prev.data.assignees, next.data.assignees);
}

export const CardTile = React.memo(CardTileImpl, areEqual);
