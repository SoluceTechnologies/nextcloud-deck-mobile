import { taskProgress } from '@/features/card/markdown/taskProgress';

it('counts the tasks and the ones that are done', () => {
  expect(taskProgress('- [x] a\n* [X] b\n1. [ ] c\ntext')).toEqual({ done: 2, total: 3 });
});

it('ignores tasks written inside a code block', () => {
  expect(taskProgress('```\n- [ ] sample\n```\n- [ ] real')).toEqual({ done: 0, total: 1 });
});

it('finds nothing in a plain description', () => {
  expect(taskProgress('Call Ann')).toEqual({ done: 0, total: 0 });
});
