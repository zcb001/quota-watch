# QuotaWatch · AI 额度到期管家

QuotaWatch 是一个本地优先的开源小工具，用来管理 AI 编程工具和 API 服务的订阅、剩余额度与到期日期。

很多人同时使用 Qoder、OpenRouter、Manus、Cursor、ChatGPT 等服务，额度分散在不同后台，过期了才发现。QuotaWatch 把它们放到一个页面里，并按紧急程度排序。

## 功能

- 记录服务、套餐、总额度、剩余额度、月费和到期日
- 服务预设模板：Qoder、OpenRouter、Manus、Cursor、ChatGPT 一键预填，再补上自己的额度与到期日
- 自动标记已过期、3 天内到期和 14 天内到期
- 续费周期与一键续期：按周 / 月 / 季 / 半年 / 年顺延到期日并重置额度，记录上次续期日
- 显示剩余额度进度、月费合计和服务数量
- 按名称搜索、按状态筛选
- JSON / CSV 导入与导出，方便备份、换设备和表格维护
- 浏览器到期通知，汇总未来 14 天内到期的服务
- PWA 支持，可安装到桌面并离线打开
- CNY / USD / EUR / JPY 多币种月费
- Skills 收藏夹：记录来源、用途、标签与安装命令，可搜索和一键复制
- 大模型调用成本计算器：按输入、输出、缓存 Token 计算单次、每日和月度成本
- Prompt / Skill 模板库：保存、搜索、复制，并可 JSON 导入导出
- 模型调用用量记录：按模型汇总请求数、Token 与成本
- 模型价格预设库、Token 估算器、API 请求代码生成器（Key 只用占位符）
- Skill 安装命令生成器、额度耗尽预测、AI 服务状态页收藏、预算告警阈值
- 全量备份与恢复、Ctrl/Cmd+K 命令面板、Markdown 报告导出
- 数据只保存在浏览器 `localStorage`，不上传账号、API Key 或用量
- 无框架、无构建步骤，克隆后即可运行

## 快速开始

```bash
git clone https://github.com/zcb001/quota-watch.git
cd quota-watch
npm start
```

然后打开 <http://localhost:4173>。

也可以把整个目录部署到 GitHub Pages、Cloudflare Pages 或任意静态网站托管服务。

## 测试

需要 Node.js 20 或更高版本：

```bash
npm test
```

## 数据格式

导出文件是普通 JSON，可以用文本编辑器查看和修改：

```json
{
  "version": 1,
  "items": [
    {
      "name": "Qoder",
      "plan": "Bot Credits",
      "totalCredits": 1000,
      "remainingCredits": 760,
      "unit": "credits",
      "monthlyCost": 0,
      "expiresAt": "2026-12-17",
      "url": "https://qoder.com",
      "notes": "额度到期前优先使用"
    }
  ]
}
```

## 路线图

- [x] 浏览器通知与到期提醒
- [x] 多币种月费
- [x] CSV 导入导出
- [x] PWA 离线安装
- [ ] 多币种月费自动换算
- [ ] 可选的 OpenRouter 余额查询（用户自行填写并仅在本机保存 API Key）

## 参与贡献

欢迎提交 Issue 和 Pull Request。请先阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可证

[MIT](LICENSE)
