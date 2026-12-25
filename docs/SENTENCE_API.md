# 单句精读 API

对 `https://cet.fulafu.com/api/sentence` 发送 GET 请求即可获取一句原文和已有精读。无需登录或密钥，支持浏览器跨域简单 GET。接口只读，不触发 AI 生成，也不修改阅读进度。内容使用和再分发仍须遵守原来源的授权。

## 直接试用

- [2026 年 12 月 25 日 11 点新闻第 3 句](https://cet.fulafu.com/api/sentence?source=news&date=2026-12-25&article=2&sentence=3)
- [2026 年 6 月四级第 2 套，仔细阅读第一篇第 5 句](https://cet.fulafu.com/api/sentence?source=cet4&date=2026-06&set=2&passage=1&sentence=5)
- [2026 年 6 月六级第 1 套，仔细阅读第一篇第 2 句](https://cet.fulafu.com/api/sentence?source=cet6&date=2026-06&set=1&passage=1&sentence=2)

## 查询参数

序号从 1 开始。只传与当前来源相关的参数，不要重复传参。

| 参数 | 适用范围 | 用法 |
| --- | --- | --- |
| source | 全部 | `news`（默认）、`cet4`、`cet6` |
| date | 新闻 | `YYYY-MM-DD`，默认北京时间今天，按本站收录批次计算 |
| article | 新闻 | 1、2、3 分别对应北京时间 6、11、15 点，默认 1。缺稿或未到发布时间时该篇返回 404 |
| date | 四六级 | 必填，考试年月 `YYYY-MM` |
| set | 四六级 | 试卷套次，默认 1 |
| section | 四六级 | `reading` 仔细阅读（默认）、`matching` 长篇阅读、`cloze` 选词填空、`writing` 写作 |
| passage | 四六级 | 同一题型中的第几篇，默认 1 |
| sentence | 全部 | 当前篇内连续句序号，默认 1。新闻标题算第 1 句，正文从第 2 句开始 |
| direction | 全部 | `current`（默认）、`previous` 或 `next`。例如 `sentence=5&direction=next` 返回第 6 句 |

## 返回结果

- `text` 是英文原文。精读可用时，`status` 为 `ready`，`analysis.translation` 为译文，`analysis.tokens` 是逐词信息，`analysis.vocabulary` 是重点词汇与词组。四六级精读还包含语法等信息。
- 已找到原文但没有可用缓存时仍返回 HTTP 200，`status` 为 `not_cached`，`analysis` 为 `null`。
- `id`、`title` 对应新闻或试卷。`sectionId` 是试卷章节 ID，新闻为 `null`。共用阅读材料保留请求的卷号，`sentenceId` 指向原卷的句子。
- `sentence` 和 `total` 是实际返回的句序号和篇内总句数。`previous`、`next` 是同一篇内的相对链接，首尾没有相邻句时对应值为 `null`。
- 参数错误返回 HTTP 400 和 `invalid_parameters`。文章或章节不存在返回 HTTP 404 和 `passage_not_found`。句序号越界返回 HTTP 404 和 `sentence_not_found`，同时提供 `total`。

## 连续读取两句

```js
const base = 'https://cet.fulafu.com';
async function read(path) {
  const response = await fetch(new URL(path, base));
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  console.log(data.text, data.analysis?.translation ?? '暂无精读');
  return data;
}

const first = await read('/api/sentence?source=cet4&date=2026-06&set=2&passage=1');
if (first.next) await read(first.next);
```
