import React from 'react';
import { Check, ChevronRight, CircleAlert, MousePointer2 } from 'lucide-react';
import { agentIds, agents, maxReviews, type AgentId, type LiveState, type Message } from '@ppt-agent/react';

export function CursorLegend({ korean, drawing }: { korean: boolean; drawing: Extract<LiveState, { kind: 'chat' }> }) {
  return <div className="cursor-legend">
    {(agentIds as AgentId[]).map(id => <span className="agent-key" key={id}>
      <MousePointer2 size={14} color={agents[id].color} fill={agents[id].color} />
      {agents[id][korean ? 'ko' : 'en']}
      {drawing?.counts && <small>{drawing.counts[id] || 0}/{drawing.count}</small>}
    </span>)}
  </div>;
}

export function DesignProcess({ stage, review, revisions = 0, korean, round }: {
  stage: 'draft' | 'review' | 'revise' | 'done';
  review?: Message['review'];
  revisions?: number;
  korean?: boolean;
  round?: number;
}) {
  const done = stage === 'done';
  const legacy = review && !review.history;
  const history = review?.history || (legacy ? [review] : []);
  const needsWork = done && review?.passed === false;
  const labels = korean ? ['초안', '검토', '수정'] : ['Draft', 'Review', 'Revise'];
  const steps = ['draft', 'review', 'revise'];
  const current = done ? steps.length : steps.indexOf(stage);
  const status = needsWork ? (korean ? '확인 필요' : 'Needs review') : (korean ? '검토 통과' : 'Passed');
  return <div className="design-process">
    {!done && <ol aria-label={korean ? '슬라이드 제작 과정' : 'Design process'}>
      {steps.map((item, index) => <li key={item} aria-current={current === index ? 'step' : undefined}
        className={current > index ? 'finished' : current === index ? 'current' : ''}>
        {current > index ? <Check size={12} /> : <span className="process-dot" />}
        {labels[index]}{item === 'review' && round ? ' ' + round + '/' + maxReviews : ''}
      </li>)}
    </ol>}
    {review && <details className={'review-notes' + (needsWork ? ' needs-work' : '')} open={!done || needsWork}>
      <summary>
        <ChevronRight size={13} />
        <span>{korean ? '검토 에이전트 피드백' : 'Review agent feedback'}</span>
      </summary>
      {history.map((item, index) => <div key={index} className="review-round">
        {!legacy && <strong>
          {korean ? (index + 1) + '차 검토' : 'Review ' + (index + 1)}
          {item.score !== undefined && ' · ' + item.score + '/100'}
          {item.passed && (korean ? ' · 통과' : ' · Passed')}
        </strong>}
        <p>{item.summary}</p>
        {item.findings.length > 0 && <ul>
          {item.findings.map((finding, i) => <li key={i}>
            <strong>{korean ? '슬라이드 ' : 'Slide '}{finding.index + 1}</strong> {finding.feedback}
          </li>)}
        </ul>}
      </div>)}
      {done && revisions > 0 && <p className="revision-result">
        <Check size={13} /> {korean ? '수정 에이전트가 슬라이드 ' + revisions + '장에 반영했습니다.' :
          'Revision agent updated ' + revisions + (revisions === 1 ? ' slide.' : ' slides.')}
      </p>}
      {needsWork && <p className="review-warning">
        {review.stop === 'limit' ? (korean ? '최대 검토 횟수에 도달했습니다.' : 'Review limit reached.') :
          (korean ? '더 적용할 변경이 없어 중지했습니다.' : 'No new changes were available.')}
        {' '}{korean ? review?.selectedRound + '차 검토본을 저장했습니다. 해당 회차의 피드백을 확인하세요.' :
          'Saved the version from review ' + review?.selectedRound + '. Check the feedback for that round.'}
      </p>}
    </details>}
    {done && !legacy && <div className={'review-verdict' + (needsWork ? ' needs-work' : '')}>
      {needsWork ? <CircleAlert size={13} /> : <Check size={13} />}
      {status} · {korean ? history.length + '회 검토' : history.length + (history.length === 1 ? ' check' : ' checks')}
      {review?.score !== undefined && ' · ' + review.score + '/100'}
    </div>}
  </div>;
}
