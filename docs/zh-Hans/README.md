# Yaori（暂定名），AkaneChat（旧名）

[日本語](../ja/README.md) / [English](../en/README.md)

创建记忆延续、不会遗忘的角色，并与他们交流。
每个角色都会自己思考、自己行动。

## 所需环境

- Windows 或 Linux
- SSD 可用空间：
  - Yaori 本体：约 30 MB。
  - Yaori 运行所用的 Node.js：电脑上没有（或版本旧）时，`start-all` 会询问是否下载到此文件夹中（`servers/local/node`）并用它运行（先显示许可证）。Windows 约 120 MB，Linux 约 240 MB（解压期间约 160 MB／300 MB）。
  - 对话、记忆和图片所占的空间，越用越多。
  - 本地 LLM 等本地模型：为安全起见，约为权重大小的 3 倍（准备期间，下载的文件和由它生成的文件同时在磁盘上）。
- API 密钥，或本地 LLM 环境（显存 10GB 以上）

## 开始使用

1. 用解压 ZIP 的文件夹中的 start-all 启动。
   - Windows：双击 `start-all.cmd`
   - Linux：`./start-all.sh`（或 `sh start-all.sh`）
   - Linux 下请在浏览器中打开 <http://127.0.0.1:8010/>
   - 无需安装。可以把文件夹移到任何喜欢的位置

2. 按照提示输入 API 密钥，或设置本地 LLM。
   ※ 也可以从 SillyTavern 或 RisuAI 迁移过来。

3. 几秒钟后，礼宾员和管家会登场，教你如何使用。

4. 如果已搭建家庭局域网，可在设置中允许手机和平板访问。

## 许可证

Yaori（暂定名）许可证 0.8（草案）。仅限非商业用途的源代码公开许可证，带有 Copyleft 条款。商业用途需要另行签订合同。请参阅 [LICENSE](../../LICENSE)。另外，此许可证是正在研究中的草案，之后会替换为正式版。
