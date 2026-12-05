import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { useTheme } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  EnrichedMarkdownTextInput,
  type EnrichedMarkdownTextInputInstance,
} from 'react-native-enriched-markdown';
import {
  AlignLeft,
  Bold,
  Check,
  Heading1,
  Heading2,
  Heading3,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link,
  List,
  ListOrdered,
  ListTodo,
  Quote,
  SquareCode,
  SquarePen,
  Strikethrough,
  type LucideIcon,
} from 'lucide-react-native';

import { IconButton, Typography } from '@/ui/components';
import { SectionCard } from '@/features/card/components/SectionCard';
import { canUseRichEditor } from './unsupportedBlocks';
import { DescriptionView } from './DescriptionView';
import { RawMarkdownEditor } from './RawMarkdownEditor';
import { MarkdownToolbar } from './MarkdownToolbar';
import { useMarkdownStyle } from './markdownStyle';

export interface DescriptionEditorProps {
  markdown: string;
  onSave: (markdown: string) => void;
  onToggleTask: (next: string) => void;
}

type RichAction = { id: string; Icon: LucideIcon; run: (ref: EnrichedMarkdownTextInputInstance) => void };
type MarkdownOnlyAction = { id: string; Icon: LucideIcon; snippet: string };

const RICH_GROUPS: ReadonlyArray<ReadonlyArray<RichAction>> = [
  [
    { id: 'bold', Icon: Bold, run: (r) => r.toggleBold() },
    { id: 'italic', Icon: Italic, run: (r) => r.toggleItalic() },
    { id: 'strike', Icon: Strikethrough, run: (r) => r.toggleStrikethrough() },
  ],
  [
    { id: 'h1', Icon: Heading1, run: (r) => r.toggleHeading(1) },
    { id: 'h2', Icon: Heading2, run: (r) => r.toggleHeading(2) },
    { id: 'h3', Icon: Heading3, run: (r) => r.toggleHeading(3) },
  ],
  [
    { id: 'ul', Icon: List, run: (r) => r.toggleUnorderedList() },
    { id: 'ol', Icon: ListOrdered, run: (r) => r.toggleOrderedList() },
    { id: 'indent', Icon: IndentIncrease, run: (r) => r.indentList() },
    { id: 'outdent', Icon: IndentDecrease, run: (r) => r.outdentList() },
  ],
];

const MARKDOWN_ONLY: ReadonlyArray<MarkdownOnlyAction> = [
  { id: 'task', Icon: ListTodo, snippet: '- [ ] ' },
  { id: 'quote', Icon: Quote, snippet: '> ' },
  { id: 'codeBlock', Icon: SquareCode, snippet: '```\n\n```' },
];

const LINK_ACTION: RichAction = { id: 'link', Icon: Link, run: (r) => r.insertLink('link', 'https://') };

function appendBlock(markdown: string, snippet: string): string {
  const body = markdown.replace(/\s+$/, '');
  return body ? `${body}\n\n${snippet}` : snippet;
}

export function DescriptionEditor({ markdown, onSave, onToggleTask }: DescriptionEditorProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const markdownStyle = useMarkdownStyle();
  const editorRef = useRef<EnrichedMarkdownTextInputInstance>(null);
  const [focused, setFocused] = useState(false);
  const [raw, setRaw] = useState<string | null>(null);
  const focusedRef = useRef(false);
  const draftRef = useRef<string | null>(null);
  const shownRef = useRef(markdown);
  const latest = useRef({ markdown, onSave, raw });
  latest.current = { markdown, onSave, raw };

  const commit = (next: string | null) => {
    if (next !== null && next !== latest.current.markdown) latest.current.onSave(next);
  };

  useEffect(
    () => () => {
      const { raw: pendingRaw } = latest.current;
      commit(pendingRaw ?? draftRef.current);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    if (focusedRef.current || markdown === shownRef.current) return;
    shownRef.current = markdown;
    editorRef.current?.setValue(markdown);
  }, [markdown]);

  const handleFocus = () => {
    focusedRef.current = true;
    setFocused(true);
  };

  const handleBlur = () => {
    focusedRef.current = false;
    setFocused(false);
    const draft = draftRef.current;
    draftRef.current = null;
    if (draft !== null) shownRef.current = draft;
    commit(draft);
  };

  const handleChangeMarkdown = (next: string) => {
    if (focusedRef.current) draftRef.current = next;
  };

  const switchToMarkdown = (snippet: string) => {
    editorRef.current
      ?.getMarkdown()
      .then((current) => {
        draftRef.current = null;
        focusedRef.current = false;
        setFocused(false);
        setRaw(appendBlock(current, snippet));
      })
      .catch(() => undefined);
  };

  const finishRaw = () => {
    commit(raw);
    setRaw(null);
  };

  const run = (action: RichAction) => () => {
    if (editorRef.current) action.run(editorRef.current);
  };

  const richGroups = [
    ...RICH_GROUPS.map((group) => group.map((action) => ({ ...action, onPress: run(action) }))),
    [
      ...MARKDOWN_ONLY.map(({ id, Icon, snippet }) => ({ id, Icon, onPress: () => switchToMarkdown(snippet) })),
      { ...LINK_ACTION, onPress: run(LINK_ACTION) },
    ],
  ];

  const doneButton = (onPress: () => void) => (
    <IconButton testID="description-done" accessibilityLabel={t('card.save')} size={32} onPress={onPress}>
      <Check size={18} color={colors.primary} />
    </IconButton>
  );

  if (raw !== null) {
    return (
      <SectionCard icon={<AlignLeft />} title={t('card.description')} action={doneButton(finishRaw)}>
        <Typography testID="raw-editor-notice" variant="caption" color="secondary">
          {t('card.rawEditorNotice')}
        </Typography>
        <RawMarkdownEditor value={raw} onChangeText={setRaw} />
      </SectionCard>
    );
  }

  if (!focused && !canUseRichEditor(markdown)) {
    return <DescriptionView markdown={markdown} onToggleTask={onToggleTask} onEdit={() => setRaw(markdown)} />;
  }

  return (
    <SectionCard
      icon={<AlignLeft />}
      title={t('card.description')}
      action={
        focused ? (
          doneButton(() => editorRef.current?.blur())
        ) : (
          <IconButton
            testID="description-edit"
            accessibilityLabel={t('card.description')}
            size={32}
            onPress={() => editorRef.current?.focus()}
          >
            <SquarePen size={18} color={colors.textTertiary} />
          </IconButton>
        )
      }
    >
      {focused ? <MarkdownToolbar testIDPrefix="md" groups={richGroups} /> : null}
      <EnrichedMarkdownTextInput
        ref={editorRef}
        defaultValue={markdown}
        testID="rich-editor"
        placeholder={t('card.addDescription')}
        scrollEnabled={false}
        markdownStyle={markdownStyle}
        cursorColor={colors.primary}
        selectionColor={`${colors.primary}55`}
        placeholderTextColor={colors.textSecondary}
        style={{ ...styles.editor, color: colors.text }}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onChangeMarkdown={handleChangeMarkdown}
      />
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  editor: { minHeight: 24, padding: 0 },
});
