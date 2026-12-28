import { useEffect, useState } from 'react';

import type Attachment from '@/database/models/Attachment';
import type { CardRemoteRef } from '@/sync/outbox/types';
import type { Account } from '@/types';

import { previewKindOf, saveAttachment, type PreviewKind } from '../attachmentFile';

export type PreviewState =
  | { status: 'idle' | 'loading' | 'unsupported' | 'failed' }
  | { status: 'ready'; uri: string; kind: PreviewKind };

export function useAttachmentPreview(
  account: Account | null,
  ref: CardRemoteRef | null,
  attachment: Attachment | null,
): PreviewState {
  const [state, setState] = useState<PreviewState>({ status: 'idle' });

  useEffect(() => {
    if (!attachment || !account || !ref) {
      setState({ status: 'idle' });
      return undefined;
    }
    const kind = previewKindOf(attachment.mime);
    if (!kind) {
      setState({ status: 'unsupported' });
      return undefined;
    }

    let active = true;
    setState({ status: 'loading' });
    saveAttachment(account, ref, attachment)
      .then((uri) => {
        if (active) setState({ status: 'ready', uri, kind });
      })
      .catch((error) => {
        console.warn('[attachment] failed to load', String(error));
        if (active) setState({ status: 'failed' });
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account?.id, ref?.cardRemoteId, attachment?.id]);

  return state;
}
