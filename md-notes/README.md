# 筆記軟體

離線 Markdown 筆記，Milkdown 編輯核心。個人用，資料存本機 .md。

## 啟動（三選一，擇一即可）

### 方法 1：雙擊 `start.py`（推薦，最省事）
電腦有裝 Python 的話，直接雙擊 `start.py`。它會自動：
- 切到正確資料夾
- 啟動本地伺服器（強制正確的 .mjs MIME type）
- 開瀏覽器到 http://localhost:8765

要停止：關閉那個黑色視窗。

### 方法 2：雙擊 `start.bat`
若你的環境允許執行 .bat。

### 方法 3：手動命令
在本資料夾（含 index.html 的資料夾）開命令提示字元，執行：
```
python -m http.server 8765
```
然後開瀏覽器到 http://localhost:8765

## 重要
- **不要**直接雙擊 index.html（file:// 模式下模組會被瀏覽器擋掉）
- 一定要透過 http://localhost:8765 開啟
- 存檔功能（File System Access API）需要 localhost 或 https

## 更新 Milkdown（進階，平常不用碰）
Milkdown 是打包後的單檔。要更新版本時，在有網路的機器：
```
cd tools
npm install @milkdown/crepe @milkdown/kit esbuild
node build-milkdown.mjs
```
