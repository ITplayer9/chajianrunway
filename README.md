# Runway 批量队列生成

一个用于 Runway 工作流页面的浏览器插件，提供任务识别、批量排队、自动运行和下载辅助能力。

## 功能概览

- 自动识别页面中的任务节点
- 将框选或识别到的任务加入队列
- 按队列顺序自动提交任务
- 支持并发任务数量控制
- 支持自动下载输出素材
- 支持自定义下载子目录

## 目录结构

```text
.
├─ manifest.json
├─ background.js
├─ content.js
├─ content.css
└─ nginx/
   └─ runway_api_proxy.conf
```

## 安装方式

### Chrome / Edge / 其他 Chromium 浏览器

1. 打开扩展管理页
   - Chrome: `chrome://extensions/`
   - Edge: `edge://extensions/`
2. 打开“开发者模式”
3. 选择“加载已解压的扩展程序”
4. 选择当前仓库目录

## 使用流程

1. 打开 Runway 工作流编辑页面
2. 通过插件面板识别或加入任务
3. 根据需要设置超时、间隔、并发数和自动下载
4. 点击开始运行，按队列自动执行

## Nginx 代理配置

仓库中的 `nginx/runway_api_proxy.conf` 提供了一个可选的本地反向代理示例，用于将本地请求转发到 Runway API。

它包含：

- `/runway-api/` 通用代理入口
- `/runway-video/create` 视频生成入口
- `/runway-video/tasks/{task_id}` 任务查询入口

如不需要本地代理，可忽略该目录。

## 说明

- 当前仓库保留的是可直接加载使用的插件版本
- 未包含下载目录中的重复文件名 `*(1).*`
- 未包含与代码无关的空白文本文件和 `.docx` 文档
