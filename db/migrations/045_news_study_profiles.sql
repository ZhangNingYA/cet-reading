BEGIN;

ALTER TABLE news_articles
  ADD COLUMN IF NOT EXISTS study_profile TEXT NOT NULL DEFAULT 'guided',
  ADD COLUMN IF NOT EXISTS study_reason TEXT NOT NULL DEFAULT '';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'news_articles_study_profile') THEN
    ALTER TABLE news_articles ADD CONSTRAINT news_articles_study_profile
      CHECK (study_profile IN ('daily', 'guided', 'challenge'));
  END IF;
END $$;

UPDATE news_articles SET study_profile = 'daily', study_reason = '篇幅约 440–520 词，主题背景较直观，句法和词汇负担适合一次完成。'
WHERE id IN ('news-c45075401b2adcd5c0e9', 'news-3cc10c275b27cd171249');

UPDATE news_articles SET study_profile = 'guided', study_reason = CASE id
  WHEN 'news-c81acba9c182ef592ac5' THEN '篇幅很短，但美国拨款、国会表决和政府停摆的制度背景会增加理解负担，适合先看词汇和背景提示。'
  WHEN 'news-b1d34b5a918a81f16064' THEN '篇幅约 1200 词，文章把 AI 攻击、政府系统漏洞和公共服务中断连成多层因果，技术词汇较集中。'
  WHEN 'news-8b5b85137843ead9edc5' THEN '篇幅不长，但段落句子较长，需同时理解气候变化、企业风险和经济影响之间的关系。'
  WHEN 'news-3be4d083a1a8468c04cf' THEN '篇幅不长，但涉及卫星遥感、氮氧化物和数据中心能源系统，专业词汇会遮蔽基本句法训练。'
  WHEN 'news-2cb1c4e60101fb628648' THEN '文章约 1200 词，涉及美国立法程序、外资持股、贸易政策和电动车产业，制度背景较多。'
  WHEN 'news-6aec3f0c99a192e32f45' THEN '篇幅很短，但以色列议会、组阁和地区政治背景是理解主线所必需的前置知识。'
  WHEN 'news-6d4841e71d488106cff9' THEN '篇幅适中，但影评依赖《沙丘》系列人物和情节，隐喻、反讽及批评性表达密集。'
  WHEN 'news-c509e375ba02076fcadf' THEN '文章约 1000 词，历史、宗教和商业语境交织，抽象名词与文化背景较多。'
  WHEN 'news-9e933e28c54f18f0081d' THEN '篇幅适中，但 AI 监管方案涉及联邦机构、开发限制和责任认定，法律政策词汇较密。'
  WHEN 'news-e6a95689c7eb6de10358' THEN '文章约 1000 词，同时讨论人物经历、AI 产业、军事应用和安全风险，主题跨度较大。'
  WHEN 'news-51018b105bbd85632408' THEN '文章涉及法学院认证、联邦助学金和执业资格，机构关系复杂，适合配合背景说明阅读。'
  WHEN 'news-ac1a9bbfef7b9cf55e0a' THEN '篇幅适中，但未成年人刑事审判、联邦与州权力关系等法律背景会增加理解难度。'
  WHEN 'news-13f9a00c861d661fdf8f' THEN '文章把伊朗能源供应、流感暴发和政府停摆放在同一背景中，事件线索较多。'
  WHEN 'news-7f2fce0c821b5b96d91f' THEN '影评篇幅超过 1200 词，人物关系、舞台经验和讽刺表达较多，适合分段精读。'
  ELSE study_reason
END
WHERE id IN (
  'news-c81acba9c182ef592ac5', 'news-b1d34b5a918a81f16064', 'news-8b5b85137843ead9edc5',
  'news-3be4d083a1a8468c04cf', 'news-2cb1c4e60101fb628648', 'news-6aec3f0c99a192e32f45',
  'news-6d4841e71d488106cff9', 'news-c509e375ba02076fcadf', 'news-9e933e28c54f18f0081d',
  'news-e6a95689c7eb6de10358', 'news-51018b105bbd85632408', 'news-ac1a9bbfef7b9cf55e0a',
  'news-13f9a00c861d661fdf8f', 'news-7f2fce0c821b5b96d91f'
);

UPDATE news_articles SET study_profile = 'challenge', study_reason = CASE id
  WHEN 'news-d3fe8c969f80c5cfb01c' THEN '约 2400 词，涉及也门内战、胡塞武装、沙特、伊朗和红海航运的多层地缘政治背景，不适合日常一次精读。'
  WHEN 'news-250d98a437a30bdcf8c6' THEN '约 1700 词，外交战略、贸易数据和专家观点交织，抽象论证长，背景知识门槛高。'
  WHEN 'news-0ebdd6c0b5ac2edeaf65' THEN '约 1800 词，横跨数据中心、核能、量子技术和多个地区的就业案例，经济学术语和比较论证密集。'
  WHEN 'news-e097ff2496c35b01b672' THEN '约 1600 词，涉及病毒进化、慢性感染、免疫逃逸和公共卫生数据，医学知识与长句负担叠加。'
  WHEN 'news-d5e43b983d8fc989ff6c' THEN '约 1300 词，韩国司法制度、弹劾程序和前总统案件构成理解主线，政治法律背景较重。'
  WHEN 'news-b04e2ca0a28c99ef31ff' THEN '约 1550 词，需要在十部小说、文学主题和评论判断之间来回切换，专名和文化引用很多。'
  WHEN 'news-98b1fb3176c46fbed648' THEN '约 1470 词，孕期麻疹风险、病例研究和疫苗政策同时展开，医学词汇与数据解释较密。'
  WHEN 'news-b739ae2fa8b4c735dde8' THEN '约 2000 词，分析西班牙极右翼、组阁和欧洲政治趋势，长篇政治评论的背景和论证负担都很高。'
  WHEN 'news-6ebffd81253ee23f91d0' THEN '约 1500 词，朝鲜军事现代化、数字募资和制裁背景交织，专有名词和地缘政治信息密集。'
  WHEN 'news-c2e8245f98f08a47d04e' THEN '约 1460 词，案件时间线、DNA 证据、警方调查和媒体改编同时出现，信息量大且主题较沉重。'
  WHEN 'news-2d63c86cfffcea1fe8b2' THEN '约 1480 词，影评需要理解人物公众形象、纪录片叙事和文化语境，批评性表达较密。'
  ELSE study_reason
END
WHERE id IN (
  'news-d3fe8c969f80c5cfb01c', 'news-250d98a437a30bdcf8c6', 'news-0ebdd6c0b5ac2edeaf65',
  'news-e097ff2496c35b01b672', 'news-d5e43b983d8fc989ff6c', 'news-b04e2ca0a28c99ef31ff',
  'news-98b1fb3176c46fbed648', 'news-b739ae2fa8b4c735dde8', 'news-6ebffd81253ee23f91d0',
  'news-c2e8245f98f08a47d04e', 'news-2d63c86cfffcea1fe8b2'
);

COMMIT;
