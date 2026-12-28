import { create } from 'zustand';

import { uploadAttachment, type PickedFile } from '@/services/deck/attachments';
import type { CardRemoteRef } from '@/sync/outbox/types';
import type { Account } from '@/types';

export type Upload = {
  id: string;
  cardLocalId: string;
  file: PickedFile;
  status: 'sending' | 'failed';
  error?: unknown;
};

type Job = Upload & { account: Account; ref: CardRemoteRef; onUploaded: () => void };

export const useUploadStore = create<{ uploads: Job[] }>()(() => ({ uploads: [] }));

let nextId = 0;
let queue: Promise<void> = Promise.resolve();

function update(id: string, change: Partial<Job>): void {
  useUploadStore.setState(({ uploads }) => ({
    uploads: uploads.map((job) => (job.id === id ? { ...job, ...change } : job)),
  }));
}

export function dismissUpload(id: string): void {
  useUploadStore.setState(({ uploads }) => ({ uploads: uploads.filter((job) => job.id !== id) }));
}

function send(job: Job): void {
  queue = queue.then(async () => {
    try {
      await uploadAttachment(job.account, job.ref, job.file);
      dismissUpload(job.id);
      job.onUploaded();
    } catch (error) {
      update(job.id, { status: 'failed', error });
    }
  });
}

export type EnqueueUploads = {
  account: Account;
  ref: CardRemoteRef;
  cardLocalId: string;
  files: PickedFile[];
  onUploaded: () => void;
};

export function enqueueUploads({ files, ...target }: EnqueueUploads): void {
  const jobs = files.map((file): Job => ({ ...target, file, id: `upload-${++nextId}`, status: 'sending' }));
  useUploadStore.setState(({ uploads }) => ({ uploads: [...uploads, ...jobs] }));
  jobs.forEach(send);
}

export function retryUpload(id: string): void {
  const job = useUploadStore.getState().uploads.find((candidate) => candidate.id === id);
  if (!job || job.status !== 'failed') return;
  update(id, { status: 'sending', error: undefined });
  send(job);
}
