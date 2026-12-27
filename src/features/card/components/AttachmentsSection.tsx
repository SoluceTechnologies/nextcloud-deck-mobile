import type { ComponentType } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { File, FileText, FolderOpen, Image as ImageIcon, Images, Paperclip, RotateCw, X } from 'lucide-react-native';

import type Attachment from '@/database/models/Attachment';
import { describeMutationError } from '@/services/shared/errors';
import {
  Button, EmptyState, Icon, IconButton, Item, List, SectionHeader, Spinner, Typography,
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
  onRetryUpload,
  onDismissUpload,
}: AttachmentsSectionProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();

  const waiting = Boolean(loading) && attachments.length === 0 && expectedCount > 0;

  const empty = attachments.length === 0 && uploads.length === 0;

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
        leading={<Icon><FileIcon /></Icon>}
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
      <SectionHeader title={t('card.files')} />
      {waiting || (empty && !onAdd) ? (
        <EmptyState testID="files-empty" loading={waiting} icon={<Paperclip />} title={t('card.noFiles')} />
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
                      <View style={styles.meta}>
                        <Typography variant="caption" color="secondary">
                          {formatSize(attachment.size)}
                        </Typography>
                        <Typography variant="caption" color="secondary">
                          {` · ${attachment.mime}`}
                        </Typography>
                      </View>
                    }
                    leading={<Icon><AttachmentIcon /></Icon>}
                    onPress={() => onOpen(attachment)}
                  />
                </View>
              );
            }),
            ...uploadRows,
          ]}
        </List>
      )}
      {onAdd ? (
        <View style={[styles.add, !empty && styles.addBelowList]}>
          <View style={styles.addButtons}>
            <Button
              variant="secondary"
              size="small"
              style={styles.addButton}
              accessibilityRole="button"
              accessibilityLabel={t('card.addPhotos')}
              icon={<Images size={18} color={colors.primary} />}
              title={t('card.photos')}
              disabled={Boolean(addBlockedReason)}
              onPress={() => onAdd('photos')}
            />
            <Button
              variant="secondary"
              size="small"
              style={styles.addButton}
              accessibilityRole="button"
              accessibilityLabel={t('card.addFiles')}
              icon={<FolderOpen size={18} color={colors.primary} />}
              title={t('card.documents')}
              disabled={Boolean(addBlockedReason)}
              onPress={() => onAdd('files')}
            />
          </View>
          {addBlockedReason ? (
            <Typography variant="caption" color="secondary" style={styles.reason}>
              {addBlockedReason}
            </Typography>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  meta: { flexDirection: 'row' },
  add: { gap: 8 },
  addBelowList: { marginTop: 8 },
  addButtons: { flexDirection: 'row', gap: 8 },
  addButton: { flex: 1, minHeight: 44 },
  reason: { paddingHorizontal: 6 },
  actions: { flexDirection: 'row', marginRight: -12 },
});
