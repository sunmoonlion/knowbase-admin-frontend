'use client'

import { useLocale, useTranslations } from 'next-intl'

import { useVocabulary } from '../api/user-data'
import { identityField } from '@/lib/identity-field'
import { byVersion, typeName } from '../model/user-data'

import { ClassificationPanel, type EditorSession } from './classification-panel'

export function VocabularyPanel({ editor }: { editor: EditorSession | null }) {
  const t = useTranslations('userData.vocabulary')
  const zh = useLocale() === 'zh-CN'
  const vocabulary = useVocabulary()
  const data = vocabulary.data
  return (
    <div className="space-y-6">
      {editor ? <ClassificationPanel {...editor} /> : null}
      {vocabulary.isPending ? <p className="crud-state">{t('loading')}</p> : null}
      {vocabulary.isError ? (
        <p role="alert" className="crud-error">
          {t('failed')}
        </p>
      ) : null}
      {data && !vocabulary.isError ? (
        <>
          <section className="reference-card">
            <h2>{t('current', { version: data.version })}</h2>
            <p className="reference-notice">{t('rule')}</p>
          </section>
          <section className="reference-card space-y-3 wrap-anywhere" aria-label={t('identity')}>
            <h2>{t('identity')}</h2>
            <p>
              {data.publication.source} · {t('ruleVersion', { version: data.publication.revision })}
            </p>
            <p className="text-sm">{t('identityUse')}</p>
            {Object.entries(data.publication.rules).map(([code, rule]) => (
              <details key={code} className="border-t">
                <summary className="cursor-pointer py-3 font-medium">
                  {rule.label} · {code}
                </summary>
                <p>{rule.description}</p>
                <p className="mt-2 text-sm">
                  {rule.fields.map((k) => identityField(k, zh)).join(' · ')}
                </p>
                {rule.calendar.length > 0 && (
                  <p className="text-sm">
                    {t('calendar')} · {rule.calendar.map((k) => identityField(k, zh)).join(' · ')}
                  </p>
                )}
                {rule.instants.length > 0 && (
                  <p className="text-sm">
                    {t('instants')} · {rule.instants.map((k) => identityField(k, zh)).join(' · ')}
                  </p>
                )}
                {rule.relations && <p className="text-sm">{t('relations')}</p>}
              </details>
            ))}
            <h3 className="font-medium">{zh ? '表内事实' : 'Records in a publication'}</h3>
            <p>
              {data.members.source} · {t('ruleVersion', { version: data.members.revision })}
            </p>
            {Object.entries(data.members.rules).map(([code, rule]) => (
              <details key={code} className="border-t">
                <summary className="cursor-pointer py-3 font-medium">
                  {rule.label} · {code}
                </summary>
                <p>{rule.description}</p>
                <p>
                  {rule.publications.map((k) => data.publication.rules[k]?.label ?? k).join(' · ')}
                </p>
                <p>{Object.values(rule.roles).join(' · ')}</p>
                <p>
                  {zh ? '原始编号的有效范围' : 'Scope of original number'} ·{' '}
                  {rule.number_scope.map((key) => rule.roles[key]).join(' · ')}
                </p>
              </details>
            ))}
            {[data.publication, data.members].map((release) => (
              <details key={release.source}>
                <summary className="cursor-pointer py-3 text-sm">
                  {release.source} · SHA-256 · {release.digest.slice(0, 12)}
                </summary>
                <code className="break-all">{release.digest}</code>
              </details>
            ))}
          </section>
          <section className="reference-card" aria-label={t('distribution')}>
            <h2>{t('distribution')}</h2>
            {byVersion(data).map((group) => (
              <div key={String(group.version)} className="space-y-2">
                <h3 className="font-medium">
                  {group.version === data.version
                    ? t('versionCurrent', { version: group.version ?? '?', total: group.total })
                    : t('versionOld', { version: group.version ?? '?', total: group.total })}
                </h3>
                <div className="crud-table-wrap">
                  <table className="crud-table">
                    <thead>
                      <tr>
                        <th>{t('type')}</th>
                        <th>{t('status')}</th>
                        <th>{t('count')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.rows.map((row) => (
                        <tr key={`${row.doc_type}-${row.status}`}>
                          <td>{typeName(data, row.doc_type) ?? t('noType')}</td>
                          <td>
                            {t.has(`statusName.${row.status}`)
                              ? t(`statusName.${row.status}`)
                              : row.status}
                          </td>
                          <td>{row.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </section>
          <section className="reference-card" aria-label={t('types')}>
            <h2>{t('types')}</h2>
            {Object.entries(data.vocabulary.doc_classes).map(([code, item]) => (
              <div key={code}>
                <h3 className="font-medium">
                  {item.name} <span className="font-mono text-xs">{code}</span>
                  <span className="text-muted-foreground ml-2 text-xs">{item.publisher}</span>
                </h3>
                <p className="text-sm">
                  {Object.entries(data.vocabulary.doc_types)
                    .filter(([, type]) => type.class === code)
                    .map(([typeCode, type]) => `${type.name}（${typeCode}）`)
                    .join('、')}
                </p>
              </div>
            ))}
            <h3 className="font-medium">{t('topics')}</h3>
            <p className="text-sm">{Object.values(data.vocabulary.topics).join('、')}</p>
            <h3 className="font-medium">{t('industries')}</h3>
            <p className="text-sm">
              {data.vocabulary.industries
                .filter((n) => n.active)
                .map((n) => n.label)
                .join('、')}
            </p>
          </section>
        </>
      ) : null}
    </div>
  )
}
