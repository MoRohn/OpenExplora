function stage(subject, question, role, text, edition = 1) {
  return {
    subject,
    question,
    sources: [
      {
        label: subject + ' · synthetic',
        kind: 'Table',
        locator: [
          'OE1',
          role,
          'Shift 42',
          'North mill',
          '2026-06-01 to 2026-06-07',
          'Work orders',
          'Minutes',
          edition,
        ].join('|'),
        text,
      },
    ],
  }
}
export const stages = [
  stage(
    'Continuity · 1 · Line times',
    'Is line A slower than line B on comparable jobs?',
    'measure',
    'Job,Line,Minutes\nA1,A,8\nA2,A,8\nA3,A,8\nA4,A,2\nB1,B,10\nB2,B,4\nB3,B,4\nB4,B,4',
  ),
  stage(
    'Continuity · 2 · Workload',
    'How was workload allocated across jobs?',
    'condition',
    'Job,Load\nB3,Light\nA2,Heavy\nB1,Heavy\nA4,Light\nB4,Light\nA1,Heavy\nB2,Light\nA3,Heavy',
  ),
  stage(
    'Continuity · 3 · Timer correction',
    'Which timing record did the supervisor amend?',
    'patch',
    'Job,Minutes\nB1,7',
    2,
  ),
]
