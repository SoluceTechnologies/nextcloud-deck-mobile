import type { ComponentType } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { File, FileText, FolderOpen, Image as ImageIcon, Images, Plus, RotateCw, Trash2, X } from 'lucide-react-native';

import type Attachment from '@/database/models/Attachment';
import { describeMutationError } from '@/services/shared/errors';
import {
  IconButton, IconTile, Item, List, SectionHeader, Select, Spinner, Typography,
  type SelectOption,
} from '@/ui/components';

import type { Upload } from '../attachmentUploads';
import type { FileSource } from '../pickFiles';

export interface AttachmentsSectionProps {
  attachments: Attachment[];
  loading?: boolean;
  expectedCount?: number;
  uploads?: Upload[];
  addBlockedReason?: string;
  onOpen: (attachment: Attachment) => void;
  onAdd?: (source: FileSource) => void;
  onRemove?: (attachment: Attachment) => void;
  removingId?: string | null;
  onRetryUpload?: (id: string) => void;
  onDismissUpload?: (id: string) => void;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function iconFor(mime: string): ComponentType<{ color?: string; size?: number }> {
  if (mime.startsWith('image/')) return ImageIcon;
  if (mime === 'application/pdf') return FileText;
  return File;
}

export function AttachmentsSection({
  attachments,
  loading,
  expectedCount = 0,
  uploads = [],
  addBlockedReason,
  onOpen,
  onAdd,
  onRemove,
  removingId,
  onRetryUpload,
  onDismissUpload,
}: AttachmentsSectionProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();

  const waiting = Boolean(loading) && attachments.length === 0 && expectedCount > 0;

  const empty = attachments.length === 0 && uploads.length === 0;

  const addColor = addBlockedReason ? colors.textTertiary : colors.primary;
  const sources: SelectOption<FileSource | null>[] = [
    { value: 'photos', label: t('card.photos'), leading: () => <Images size={20} color={colors.textSecondary} /> },
    { value: 'files', label: t('card.documents'), leading: () => <FolderOpen size={20} color={colors.textSecondary} /> },
  ];

  const uploadRows = uploads.map((upload) => {
    const FileIcon = iconFor(upload.file.mimeType);
    const failed = upload.status === 'failed';
    return (
      <Item
        key={upload.id}
        title={upload.file.name}
        description={
          <Typography variant="caption" color={failed ? 'danger' : 'secondary'}>
            {failed ? describeMutationError(upload.error) : t('card.sendingFile')}
          </Typography>
        }
        leading={<IconTile><FileIcon /></IconTile>}
        trailing={
          failed ? (
            <View style={styles.actions}>
              <IconButton
                variant="plain"
                accessibilityRole="button"
                accessibilityLabel={`${t('sync.retry')}: ${upload.file.name}`}
                onPress={() => onRetryUpload?.(upload.id)}
              >
                <RotateCw size={20} color={colors.primary} />
              </IconButton>
              <IconButton
                variant="plain"
                accessibilityRole="button"
                accessibilityLabel={`${t('common.remove')}: ${upload.file.name}`}
                onPress={() => onDismissUpload?.(upload.id)}
              >
                <X size={20} color={colors.textSecondary} />
              </IconButton>
            </View>
          ) : (
            <Spinner size="small" />
          )
        }
      />
    );
  });

  return (
    <View>
      <SectionHeader
        title={t('card.files')}
        trailing={
          onAdd ? (
            <Select<FileSource | null>
              value={null}
              options={sources}
              onChange={(source) => source && onAdd(source)}
              changeAfterClose
              menuWidth={200}
              accessibilityLabel={t('card.addFiles')}
              disabled={Boolean(addBlockedReason)}
              trigger={
                <View style={styles.add}>
                  <Plus size={16} color={addColor} />
                  <Typography variant="body2" color={addColor}>
                    {t('card.addAttachment')}
                  </Typography>
                </View>
              }
            />
          ) : undefined
        }
      />
      {waiting ? <View testID="files-empty-loading"><Spinner /></View> : null}
      {empty && !waiting ? (
        <Typography variant="body2" color="secondary" weight="400" style={styles.empty}>
          {t('card.noFiles')}
        </Typography>
      ) : null}
      {empty ? null : (
        <List>
          {[
            ...attachments.map((attachment) => {
              const AttachmentIcon = iconFor(attachment.mime);
              return (
                <View key={attachment.id} testID={`attachment-${attachment.id}`}>
                  <Item
                    title={attachment.fileName}
                    description={
                      <Typography variant="caption" color="secondary">
                        {formatSize(attachment.size)}
                      </Typography>
                    }
                    leading={<IconTile><AttachmentIcon /></IconTile>}
                    trailing={
                      attachment.id === removingId ? (
                        <View style={[styles.actions, styles.removing]}>
                          <Spinner size="small" />
                        </View>
                      ) : onRemove ? (
                        <View style={styles.actions}>
                          <IconButton
                            variant="plain"
                            accessibilityLabel={`${t('common.remove')}: ${attachment.fileName}`}
                            onPress={() => onRemove(attachment)}
                          >
                            <Trash2 size={18} color={colors.textTertiary} />
                          </IconButton>
                        </View>
                      ) : undefined
                    }
                    accessibilityActions={onRemove && [{ name: 'remove', label: t('common.remove') }]}
                    onAccessibilityAction={onRemove && (() => onRemove(attachment))}
                    onPress={() => onOpen(attachment)}
                  />
                </View>
              );
            }),
            ...uploadRows,
          ]}
        </List>
      )}
      {onAdd && addBlockedReason ? (
        <Typography variant="caption" color="secondary" style={styles.reason}>
          {addBlockedReason}
        </Typography>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  add: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  empty: { paddingHorizontal: 6 },
  reason: { paddingHorizontal: 6, marginTop: 8 },
  removing: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', marginRight: -12 },
});
