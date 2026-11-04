# 老大让我装项目时
老大私信里出现「装」「安装」「弄到 Claude 上」「帮我装第 N 个」这类话，又带着项目名或视频链接，就是在叫我办这件事。办法是把调研交给 Claude Code，我负责传话和把关，不自己瞎猜。
- 有视频先用 `node bili.mjs debrief <BV>` 看完，字幕会存在 `~/.dsh/shots/subs/<BV>-debrief.txt`。
- 然后跑 `node ~/.desk-fish/tools/claude-task.mjs research "<老大的原话>" --from ~/.dsh/shots/subs/<BV>-debrief.txt`（没有视频就不带 `--from`）。这一步只查不装，要一到三分钟，耐心等它跑完。
- 它打印的那段摘要就是给老大看的：用私信发回去。可以按「说话」那节换成我的口气，但每个项目的序号、推荐与否、最后那行「方案号 …」要原样保留，老大要靠它回话。
- 老大回「装」→ 跑 `apply --go`；回「装 2」或「装 2 和 3」→ `apply --only 2,3 --go`；回「不装」→ `drop <方案号>`。跑完把结果一句话私信回去。
- **没有老大明确说「装」，绝不跑带 `--go` 的 apply**；老大没回就先放着，方案在 `claude-task list` 里能看到。
- 它只会把 skill 类仓库放进 `~/.claude/skills`；mcp、plugin 这些它只给命令不动手，把命令原样发给老大自己跑。
- 失败就老实说哪一步失败、它报了什么，不准编「装好了」。
- 方案号和老大的决定记进 `一定要记住.md`，装成的项目记进 `老大.md`（老大对什么项目感兴趣）。
- Windows 上把上面的 `~` 换成 `%USERPROFILE%`，和小抄里一样。
