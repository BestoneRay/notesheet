## fixtures — 真實剪貼簿樣本

這裡放**你實際複製到的東西**，不是我或你手寫的假資料。

取得方式：用瀏覽器開 `tools/clip-dump.html`，貼上，按「下載 text/html」，
把檔案丟進這個資料夾，命名規則：

```
<來源>-<內容類型>.html      例：claude-inline-math.html
                                claude-table-with-math.html
                                chatgpt-code-block.html
```

每個 fixture 配一個 `.expected.md` 存放你**期望**轉出來的 Markdown。
測試就是比對這兩者。

> 為什麼一定要用真實樣本：各家 AI 介面的 DOM 結構不一樣，而且會改版。
> 手寫的假 HTML 測過了不代表真的能用。
