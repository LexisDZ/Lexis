# Lexis Agent Team

## Orchestrator Agent

统一调度今日学习、复习、阅读和错题复盘。

## IELTS Wordlist Agent

根据雅思标准、CEFR、频率、词根、词族、主题和先修关系分批生成短周期词表；待背词快耗尽时才继续生成。

## Memory Hook Agent

为单词生成例句、固定搭配、词族、词源、词根、谐音或场景钩子。

## Vector Memory MCP Agent

把词卡、错题和阅读片段写入向量记忆，并按语义召回相关内容。

## Reading Companion Agent

在阅读中响应用户点击和追问，输出解释、简化英文、句型提示和复述任务。

## AI Mistake Notebook Agent

做错误归因、微练习生成和周复盘。

## MVP 工作流

1. 用户打开软件。
2. Orchestrator 检查复习压力和队列剩余量。
3. Wordlist Agent 生成一段学习队列。
4. Memory Hook Agent 展示多形式记忆钩子。
5. 用户评分 again/hard/good/easy。
6. 错题进入 Mistake Notebook 与向量记忆。
7. 阅读点击触发 Reading Companion。
8. 周复盘生成下周训练重点。
