import { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, useTheme } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  CalendarClock, CalendarDays, ChevronRight, Ellipsis, Link2, Lock, Palette, Tag, Users, X,
} from 'lucide-react-native';

import { useAccountStore } from '@/stores/accountStore';
import { useActiveAccount } from '@/hooks/useAccounts';
import { useCard } from '@/database/hooks/useCard';
import { useAccountCards, useBoards } from '@/database/hooks/useBoards';
import { useBoardStacks } from '@/database/hooks/useBoardContent';
import { useCardAttachments, useCardComments } from '@/database/hooks/useCardDetail';
import { useDatabase } from '@/database/DatabaseProvider';
import type Attachment from '@/database/models/Attachment';
import type Card from '@/database/models/Card';
import { safeWrite } from '@/database/utils/safeTransaction';
import { useBoardLabels, useCardAssignees, useCardLabels } from '@/database/hooks/useCardRelations';
import { useCardActions } from '@/features/board/hooks/useCardActions';
import { dismissUpload, enqueueUploads, retryUpload, useUploadStore } from '@/features/card/attachmentUploads';
import { AssigneesSheet } from '@/features/card/components/AssigneesSheet';
import { AttachmentPreview } from '@/features/card/components/AttachmentPreview';
import { AttachmentsSection } from '@/features/card/components/AttachmentsSection';
import { CardIdentity } from '@/features/card/components/CardIdentity';
import { CardMenu } from '@/features/card/components/CardMenu';
import { CardPickerSheet } from '@/features/card/components/CardPickerSheet';
import { ColorSheet } from '@/features/card/components/ColorSheet';
import { CommentsSection } from '@/features/card/components/CommentsSection';
import { DateRow } from '@/features/card/components/DateRow';
import { DependenciesSheet } from '@/features/card/components/DependenciesSheet';
import { LabelsSheet } from '@/features/card/components/LabelsSheet';
import { dueStateOf } from '@/features/card/dueState';
import { useCardDetailSync } from '@/features/card/hooks/useCardDetailSync';
import { DescriptionEditor } from '@/features/card/markdown/DescriptionEditor';
import { DescriptionView } from '@/features/card/markdown/DescriptionView';
import {
  parseArray, participantName, participantsOf, type Participant,
} from '@/features/card/participants';
import { pickFiles, type FileSource } from '@/features/card/pickFiles';
import { deleteAttachment } from '@/services/deck/attachments';
import { describeMutationError } from '@/services/shared/errors';
import { useIsOnline } from '@/services/shared/network';
import {
  Checkbox, IconButton, IconTile, Item, List, ScreenHeader, SectionHeader, Typography,
  ViewContainer,
} from '@/ui/components';
import { formatRelative } from '@/utils/relativeTime';

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Typography variant="caption" color="secondary">
        {label}
      </Typography>
      <Typography variant="body1">{value}</Typography>
    </View>
  );
}

export default function CardDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const accountId = useAccountStore((s) => s.activeAccountId);

  const card = useCard(id);
  const boards = useBoards(accountId);
  const stacks = useBoardStacks(accountId, card?.boardId ?? null);
  const cardLabels = useCardLabels(accountId, card?.id ?? null);
  const boardLabels = useBoardLabels(accountId, card?.boardId ?? null);
  const cardAssignees = useCardAssignees(accountId, card?.id ?? null);
  const accountCards = useAccountCards(accountId);
  const activeAccount = useActiveAccount(accountId);
  const cardActions = useCardActions(accountId);
  const comments = useCardComments(accountId, card?.id ?? null);
  const attachments = useCardAttachments(accountId, card?.id ?? null);
  const { hasMore, loadMore, refresh, loading: detailLoading } = useCardDetailSync(accountId, id);
  const online = useIsOnline();
  const allUploads = useUploadStore((s) => s.uploads);
  const uploads = useMemo(() => allUploads.filter((u) => u.cardLocalId === id), [allUploads, id]);
  const [colorSheetVisible, setColorSheetVisible] = useState(false);
  const [labelsSheetVisible, setLabelsSheetVisible] = useState(false);
  const [assigneesSheetVisible, setAssigneesSheetVisible] = useState(false);
  const [dependenciesSheetVisible, setDependenciesSheetVisible] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [pickerPurpose, setPickerPurpose] = useState<'move' | 'copy' | null>(null);
  const [previewing, setPreviewing] = useState<Attachment | null>(null);
  const db = useDatabase();
  const [removingId, setRemovingId] = useState<string | null>(null);
  const dependencies = useMemo(() => {
    const ids = parseArray<string>(card?.dependentCardsJson ?? '[]');
    return ids.map((remoteId) => {
      const match = accountCards.find((c) => c.remoteId === remoteId);
      return { remoteId, title: match ? match.title : `#${remoteId}` };
    });
  }, [card?.dependentCardsJson, accountCards]);

  const board = boards.find((b) => b.id === card?.boardId);
  const canEdit = board?.canEdit !== false;
  const participants = useMemo(
    () => (board ? participantsOf(board) : []),
    [board?.usersJson, board?.aclJson],
  );

  const closeButton = (
    <IconButton
      variant="ghost"
      round
      size={40}
      testID="card-close"
      accessibilityLabel={t('common.close')}
      onPress={() => router.back()}
    >
      <X size={22} color={colors.text} />
    </IconButton>
  );

  const menuButton = (
    <IconButton
      variant="ghost"
      round
      size={40}
      testID="card-menu"
      accessibilityLabel={t('card.menu.title')}
      onPress={() => setMenuVisible(true)}
    >
      <Ellipsis size={22} color={colors.text} />
    </IconButton>
  );

  if (!card) {
    return (
      <ViewContainer>
        <SafeAreaView edges={['top', 'left', 'right']} style={styles.flex}>
          <ScreenHeader left={closeButton} />
          <View style={styles.deleted}>
            <Typography align="center">{t('card.deleted')}</Typography>
          </View>
        </SafeAreaView>
      </ViewContainer>
    );
  }

  const stack = stacks.find((s) => s.id === card.stackId);

  const attachmentRef =
    board?.remoteId && stack?.remoteId && card.remoteId
      ? { boardRemoteId: board.remoteId, stackRemoteId: stack.remoteId, cardRemoteId: card.remoteId }
      : null;

  const addFiles = async (source: FileSource) => {
    if (!activeAccount || !attachmentRef) return;
    const files = await pickFiles(source);
    enqueueUploads({ account: activeAccount, ref: attachmentRef, cardLocalId: card.id, files, onUploaded: refresh });
  };

  const removeFile = async (attachment: Attachment) => {
    if (!activeAccount || !attachmentRef) return;
    setRemovingId(attachment.id);
    try {
      await deleteAttachment(activeAccount, attachmentRef, attachment);
      await safeWrite(
        db,
        () =>
          db.batch([
            attachment.prepareDestroyPermanently(),
            card.prepareUpdate((row: Card) => {
              row.attachmentCount = Math.max(0, row.attachmentCount - 1);
            }),
          ]),
        10000,
        'attachment:remove',
      );
    } catch (error) {
      Alert.alert(t('card.removeFile.failed'), describeMutationError(error));
    } finally {
      setRemovingId(null);
      refresh();
    }
  };

  const confirmRemoveFile = (attachment: Attachment) =>
    Alert.alert(
      t('card.removeFile.title'),
      t(attachment.attachmentType === 'file' ? 'card.removeFile.keeps' : 'card.removeFile.deletes', {
        name: attachment.fileName,
      }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('common.remove'), style: 'destructive', onPress: () => void removeFile(attachment) },
      ],
    );

  const toggleDone = canEdit
    ? () => void cardActions.setDone(card, !card.doneAt).catch(() => undefined)
    : undefined;
  const whenEditable = <T,>(value: T): T | undefined => (canEdit ? value : undefined);
  const chevron = canEdit ? <ChevronRight size={20} color={colors.textTertiary} /> : undefined;

  const dueState = dueStateOf(card.duedate ?? null, card.doneAt ?? null, Date.now());
  const overdueLine =
    dueState.kind === 'overdue'
      ? `${t('card.needsAttention')} · ${t('card.overdue', { count: dueState.days })}`
      : undefined;

  return (
    <ViewContainer>
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.flex}>
        <ScreenHeader left={closeButton} right={menuButton} />
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
        >
          <CardIdentity
            title={card.title}
            boardTitle={board?.title ?? ''}
            stackTitle={stack?.title ?? ''}
            onChangeTitle={whenEditable((title: string) => void cardActions.patch(card, { title }).catch(() => undefined))}
          />
          {canEdit ? null : (
            <View style={styles.readOnly}>
              <Lock size={16} color={colors.textSecondary} />
              <Typography variant="caption" color="secondary" style={styles.flex}>{t('card.readOnly')}</Typography>
            </View>
          )}
          <View testID="card-sections" style={styles.sections}>
            <List>
              <Item
                title={t(card.doneAt ? 'card.markNotDone' : 'card.markDone')}
                accessibilityRole="checkbox"
                leading={
                  <Checkbox
                    testID="card-done"
                    checked={Boolean(card.doneAt)}
                    accessibilityLabel={t(card.doneAt ? 'card.markNotDone' : 'card.markDone')}
                    onPress={toggleDone}
                  />
                }
                onPress={toggleDone}
              />
              <DateRow
                label={t('card.startDate')}
                emptyLabel={t('card.noStartDate')}
                icon={<IconTile><CalendarDays /></IconTile>}
                value={card.startdate ?? null}
                onChange={whenEditable((v: number | null) => void cardActions.patch(card, { startdate: v }).catch(() => undefined))}
              />
              <DateRow
                label={t('card.dueDate')}
                emptyLabel={t('card.noDueDate')}
                icon={<IconTile><CalendarClock /></IconTile>}
                value={card.duedate ?? null}
                overdueLine={overdueLine}
                onChange={whenEditable((v: number | null) => void cardActions.patch(card, { duedate: v }).catch(() => undefined))}
              />
            </List>

            <List>
              <Item
                title={t('card.labels')}
                description={
                  cardLabels.length > 0 ? cardLabels.map((l) => l.title).join(', ') : t('card.noLabels')
                }
                leading={<IconTile><Tag /></IconTile>}
                trailing={chevron}
                onPress={whenEditable(() => setLabelsSheetVisible(true))}
              />
              <Item
                title={t('card.assignees')}
                description={
                  cardAssignees.length > 0
                    ? cardAssignees.map((a) => a.displayName).join(', ')
                    : t('card.noAssignees')
                }
                leading={<IconTile><Users /></IconTile>}
                trailing={chevron}
                onPress={whenEditable(() => setAssigneesSheetVisible(true))}
              />
              <Item
                title={t('card.dependencies')}
                description={
                  dependencies.length > 0
                    ? dependencies.map((d) => d.title).join(', ')
                    : t('card.noDependencies')
                }
                leading={<IconTile><Link2 /></IconTile>}
                trailing={chevron}
                onPress={whenEditable(() => setDependenciesSheetVisible(true))}
              />
              <Item
                title={t('card.color')}
                description={card.color ?? t('card.noColor')}
                leading={
                  card.color ? (
                    <View style={[styles.colorTile, { backgroundColor: card.color }]}>
                      <Palette size={20} color="#ffffff" />
                    </View>
                  ) : (
                    <IconTile><Palette /></IconTile>
                  )
                }
                trailing={chevron}
                onPress={whenEditable(() => setColorSheetVisible(true))}
              />
            </List>
            {canEdit ? (
              <DescriptionEditor
                markdown={card.description}
                onSave={(md) => void cardActions.patch(card, { description: md }).catch(() => undefined)}
                onToggleTask={(next) => void cardActions.patch(card, { description: next }).catch(() => undefined)}
              />
            ) : (
              <DescriptionView markdown={card.description} />
            )}
            <AttachmentsSection
              attachments={attachments}
              loading={detailLoading}
              expectedCount={card.attachmentCount}
              uploads={uploads}
              addBlockedReason={
                !card.remoteId ? t('card.addFileUnsynced') : online ? undefined : t('card.addFileOffline')
              }
              onOpen={setPreviewing}
              onAdd={whenEditable((source: FileSource) => void addFiles(source).catch(() => undefined))}
              onRemove={whenEditable(online && attachmentRef ? confirmRemoveFile : undefined)}
              removingId={removingId}
              onRetryUpload={retryUpload}
              onDismissUpload={dismissUpload}
            />
            <CommentsSection
              comments={comments}
              hasMore={hasMore}
              loading={detailLoading}
              expectedCount={card.commentsCount}
              me={activeAccount?.davUserId ?? ''}
              onLoadMore={loadMore}
              onSubmit={(message, parentRemoteId) =>
                void cardActions.addComment(card, message, parentRemoteId).catch(() => undefined)
              }
              onEdit={(comment, message) =>
                void cardActions.editComment(comment, message).catch(() => undefined)
              }
              onDelete={(comment) => void cardActions.removeComment(comment).catch(() => undefined)}
            />
            <View>
              <SectionHeader title={t('card.details.title')} />
              <List>
                {card.owner ? (
                  <DetailRow
                    label={t('card.details.createdBy')}
                    value={participantName(participants, card.owner, activeAccount)}
                  />
                ) : null}
                {card.createdAt > 0 ? (
                  <DetailRow
                    label={t('card.details.created')}
                    value={formatRelative(card.createdAt)}
                  />
                ) : null}
                {card.lastModified > 0 ? (
                  <DetailRow
                    label={t('card.details.modified')}
                    value={formatRelative(card.lastModified)}
                  />
                ) : null}
              </List>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
      <ColorSheet
        visible={colorSheetVisible}
        value={card.color ?? null}
        onClose={() => setColorSheetVisible(false)}
        onSelect={(c) => void cardActions.patch(card, { color: c }).catch(() => undefined)}
      />
      <LabelsSheet
        visible={labelsSheetVisible}
        boardLabels={boardLabels}
        selected={cardLabels.map((l) => l.id)}
        onClose={() => setLabelsSheetVisible(false)}
        onToggle={(id, on) =>
          void (on ? cardActions.addLabel(card, id) : cardActions.removeLabel(card, id)).catch(() => undefined)
        }
        onCreate={(input) =>
          void cardActions
            .createLabel(card.boardId, input)
            .then((newId) => (newId ? cardActions.addLabel(card, newId) : undefined))
            .catch(() => undefined)
        }
      />
      <AssigneesSheet
        visible={assigneesSheetVisible}
        account={activeAccount}
        participants={participants}
        selected={cardAssignees.map(
          (a): Participant => ({
            participant: a.participant,
            displayName: a.displayName,
            assigneeType: a.assigneeType,
          }),
        )}
        onClose={() => setAssigneesSheetVisible(false)}
        onToggle={(p, on) =>
          void (on ? cardActions.assignUser(card, p) : cardActions.unassignUser(card, p)).catch(() => undefined)
        }
      />
      <DependenciesSheet
        visible={dependenciesSheetVisible}
        accountId={accountId}
        cardId={card.id}
        dependencies={dependencies}
        onClose={() => setDependenciesSheetVisible(false)}
        onAdd={(id) => void cardActions.addDependency(card, id).catch(() => undefined)}
        onRemove={(id) => void cardActions.removeDependency(card, id).catch(() => undefined)}
      />
      <CardMenu
        visible={menuVisible}
        card={card}
        onClose={() => setMenuVisible(false)}
        onMove={whenEditable(() => setPickerPurpose('move'))}
        onCopy={() => setPickerPurpose('copy')}
        onArchive={whenEditable(() => {
          void cardActions.setArchived(card, !card.archived).catch(() => undefined);
          router.back();
        })}
        onDelete={whenEditable(() => {
          void cardActions.remove(card).catch(() => undefined);
          router.back();
        })}
      />
      <AttachmentPreview
        attachment={previewing}
        account={activeAccount}
        ref_={attachmentRef}
        onClose={() => setPreviewing(null)}
      />
      <CardPickerSheet
        visible={pickerPurpose !== null}
        accountId={accountId}
        mode="stack"
        initialBoardLocalId={card.boardId}
        excludeStackLocalId={pickerPurpose === 'move' ? card.stackId : null}
        title={t(pickerPurpose === 'copy' ? 'card.picker.copyTo' : 'card.picker.moveTo')}
        onClose={() => setPickerPurpose(null)}
        onPick={({ stackLocalId }) => {
          const action = pickerPurpose === 'copy'
            ? cardActions.clone(card, stackLocalId)
            : cardActions.move(card, stackLocalId);
          void action.catch(() => undefined);
          router.back();
        }}
      />
    </ViewContainer>
  );
}

const MAX_CONTENT_WIDTH = 700;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  deleted: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  scroll: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingBottom: 32,
  },
  sections: { marginTop: 24, gap: 24 },
  readOnly: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  colorTile: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  detailRow: { paddingHorizontal: 16, paddingVertical: 12, gap: 2 },
});
