import { notFound } from "next/navigation";
import styles from "./legal.module.css";

const docs = {
  terms: { title: "服务条款", updated: "2026 年 7 月 20 日", sections: [["使用资格","你需要对自己的账号和通过账号发布的内容负责。不得利用 RobForum 从事欺诈、骚扰、侵权、垃圾信息传播或违反适用法律的活动。"],["用户内容","你保留对原创内容的权利，同时授予 RobForum 为提供、展示和分发服务所需的非独占许可。你必须确保拥有所上传内容的合法权利。"],["账号处置","对于违反社区规则、危害平台安全或侵犯他人权益的账号，平台可以限制功能、暂停或终止服务。"],["责任限制","服务按现状提供。正式商业运营前，运营方应根据所在地法律完善主体信息、争议处理方式和消费者权益条款。"]] },
  privacy: { title: "隐私政策", updated: "2026 年 7 月 20 日", sections: [["收集的信息","当前版本保存邮箱、用户名、显示名称、密码哈希、会话、帖子、互动和必要的时间记录。我们不会保存明文密码。"],["信息用途","信息用于提供账号登录、内容发布、社区互动、通知、安全防护和平台管理功能。"],["Cookie","登录状态通过 HttpOnly、SameSite Cookie 维持。该 Cookie 不能被前端 JavaScript 读取。"],["数据权利","正式运营时，应向用户提供访问、更正、导出和删除个人数据的渠道，并明确数据保留期限与联系方法。"]] },
  cookies: { title: "Cookie 政策", updated: "2026 年 7 月 20 日", sections: [["必要 Cookie","RobForum 使用名为 robforum_session 的必要 Cookie 维持登录状态。禁用它将导致登录功能不可用。"],["安全属性","会话 Cookie 设置为 HttpOnly 和 SameSite=Lax；生产环境通过 HTTPS 时同时启用 Secure。"],["分析与广告","当前版本没有植入第三方广告或分析 Cookie。若未来新增，将在部署前更新本政策并按适用法律征得同意。"]] },
} as const;

export function generateStaticParams(){ return Object.keys(docs).map(document=>({document})); }
export default async function LegalPage({params}:{params:Promise<{document:string}>}){const {document}=await params;const doc=docs[document as keyof typeof docs];if(!doc)notFound();return <main className={styles.page}><a href="/" className={styles.brand}><img src="/brand/robforum-glass-logo.png" alt="RobForum"/><span>RobForum</span></a><article><span>LEGAL</span><h1>{doc.title}</h1><time>最后更新：{doc.updated}</time><p className={styles.intro}>本页面提供 RobForum 当前版本的基础政策说明。正式商业运营前应由适用法域的专业法律顾问审阅。</p>{doc.sections.map(([title,content])=><section key={title}><h2>{title}</h2><p>{content}</p></section>)}<footer><a href="/">返回 RobForum</a></footer></article></main>}
