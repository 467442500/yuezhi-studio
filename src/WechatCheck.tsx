import { useState } from 'react'
import { allPhotos, type Article } from './article'
import { wechatBody } from './effects'
import { withLinks } from './wechatCopy'

// Compare the two fragments, not a live account. Neither fragment is inserted into the page.
function counts(html: string) {
  const template = document.createElement('template')
  template.innerHTML = html
  const root = template.content
  const clicks = Array.from(root.querySelectorAll<SVGElement>('animate,animateTransform')).filter(
    (node) =>
      node
        .getAttribute('begin')
        ?.split(';')
        .some((start) => start.trim().startsWith('click')),
  )
  const translate = (units: number) =>
    clicks.filter(
      (node) =>
        parseFloat(node.getAttribute('to') ?? '') === -units &&
        node.getAttribute('type') === 'translate',
    ).length
  return {
    滚动与自动轮播: root.querySelectorAll('animateTransform[repeatCount="indefinite"]').length,
    左右滑动相册: Array.from(root.querySelectorAll('section,div')).filter((node) =>
      ['auto', 'scroll'].includes((node as HTMLElement).style.overflowX),
    ).length,
    拆信与展开: clicks.filter((node) => node.getAttribute('attributeName') === 'height').length,
    点击揭晓: clicks.filter(
      (node) =>
        node.getAttribute('attributeName') === 'opacity' &&
        node.ownerSVGElement?.hasAttribute('viewBox'),
    ).length,
    问答选项: translate(360),
    热区换图: translate(200),
    带地址的图片: Array.from(root.querySelectorAll('img,image')).filter((node) =>
      ['data-src', 'src', 'href', 'xlink:href'].some((attr) =>
        /^(https?:\/\/|data:image\/)/i.test(node.getAttribute(attr) ?? ''),
      ),
    ).length,
    'SVG 图形': root.querySelectorAll('svg').length,
  }
}

function compare(work: Article, expanded: boolean, html: string) {
  const source = withLinks(
    work,
    allPhotos(work).map(() => 'https://mmbiz.qpic.cn/preview'),
  )
  const expected = counts(wechatBody(source, expanded ? 'expanded' : 'interactive'))
  const result = counts(html)
  return (Object.keys(expected) as (keyof typeof expected)[])
    .filter((key) => expected[key])
    .map((key) => ({ key, expected: expected[key], actual: result[key] }))
}

export function WechatCheck({ work, expanded }: { work: Article; expanded: boolean }) {
  const [rows, show] = useState<ReturnType<typeof compare>>()
  const [error, setError] = useState('')
  return (
    <details className="wx-review">
      <summary>检查粘贴结果</summary>
      <p>
        从公众号编辑器复制刚粘贴的整篇正文，再粘贴到下方。仅在本机对比当前互动版，不上传或修改文章。
      </p>
      <textarea
        rows={2}
        aria-label="粘贴公众号正文进行检查"
        placeholder="在这里粘贴从公众号复制回来的正文"
        value=""
        onChange={() => {}}
        onPaste={(e) => {
          e.preventDefault()
          const html = e.clipboardData.getData('text/html')
          setError(html ? '' : '没有收到富文本，请复制正文区的内容，使用普通粘贴。')
          show(html ? compare(work, expanded, html) : undefined)
        }}
      />
      {error && <p role="alert">{error}</p>}
      {rows && (
        <div aria-live="polite">
          {rows.length ? (
            <>
              <table>
                <thead>
                  <tr>
                    <th>检查项</th>
                    <th>导出</th>
                    <th>粘贴回来</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ key, expected, actual }) => (
                    <tr key={key}>
                      <td>{key}</td>
                      <td>{expected}</td>
                      <td className={actual === expected ? '' : 'different'}>
                        {actual}
                        {actual < expected ? ' · 减少' : actual > expected ? ' · 增加' : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>
                {rows.some((r) => r.expected > r.actual)
                  ? '部分结构在往返复制中减少。缺图可补微信图片地址，互动丢失可尝试同步草稿。'
                  : '当前计数没有减少。'}
                这里只检查标签和属性，图片能否加载、动画能否播放还需用手机预览。
              </p>
            </>
          ) : (
            <p>当前文章没有可检查的互动或图片。</p>
          )}
        </div>
      )}
    </details>
  )
}
