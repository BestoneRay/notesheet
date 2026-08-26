Attribute VB_Name = "WaferMerge"
Option Explicit

'==========================================================================
'  Wafer 數據整理巨集  WaferMerge  v1.0
'  --------------------------------------------------------------------
'  執行的四件事（原始欄位、原始列一律不修改，結果都加在最右邊的新欄）：
'   ① 每張「X RWK」表依 Wafer ID 取「時間欄」最新的那一筆（不刪任何列）
'   ② 在 X 表最右邊加 RWK_<欄名> 欄，放本表 RWK 的最新值
'      RWK 有、X 表沒有的 Wafer ID → 在最下面補一整列（Config 可改成「略過」）
'   ③ 依 Config② 清單跨表移植：新欄名 = 來源表名_來源欄位
'      取值 = 來源表 RWK 最新值，沒有才用來源表原值
'      本表沒有的 Wafer ID 一律略過，不補列
'   ④ 加合併欄 = 時間欄的顯示文字 & 分隔符號 & Wafer ID
'  --------------------------------------------------------------------
'  可以重複執行：同名新欄會被覆蓋，不會一直長出重複欄位。
'==========================================================================

Public Const CFG_SHEET As String = "01_Config"
Public Const LOG_SHEET As String = "99_LOG"

Public SilentMode As Boolean          ' True = 不跳訊息視窗（自動化用）

' ---- 設定值 ----
Private gIdHdr As String
Private gTimeHdr As String
Private gRwkSuffix As String
Private gKeyHdr As String
Private gSep As String
Private gAddMissing As Boolean
Private gRwkCols As Collection        ' ① 要帶出的欄名
Private gTrpSrc As Collection         ' ② 來源工作表
Private gTrpCol As Collection         ' ② 來源欄位
Private gLog As Collection


'==========================  入口  ==========================
Public Sub RunWaferMerge()
    RunOnWorkbook ActiveWorkbook
End Sub


'  第一次使用：自動建立 01_Config 設定表（已存在就不動它）
Public Sub CreateConfigSheet()
    Dim wb As Object, ws As Object
    Set wb = ActiveWorkbook
    On Error Resume Next
    Set ws = Nothing
    Set ws = wb.Worksheets(CFG_SHEET)
    On Error GoTo 0
    If Not ws Is Nothing Then
        If Not SilentMode Then MsgBox CFG_SHEET & " 已經存在，沒有更動。", vbInformation, "WaferMerge"
        Exit Sub
    End If

    Set ws = wb.Worksheets.Add(wb.Worksheets(1))
    ws.Name = CFG_SHEET

    ws.Cells(1, 1).Value = "設定項目"
    ws.Cells(1, 2).Value = "值"
    ws.Cells(1, 3).Value = "說明"
    ws.Cells(1, 4).Value = "① RWK 帶出欄位"
    ws.Cells(1, 6).Value = "② 移植-來源工作表"
    ws.Cells(1, 7).Value = "② 移植-來源欄位"

    ws.Cells(2, 1).Value = "Wafer ID 欄位標題":  ws.Cells(2, 2).Value = "Wafer ID"
    ws.Cells(2, 3).Value = "各表對齊用的鍵值欄"
    ws.Cells(3, 1).Value = "時間欄位標題":       ws.Cells(3, 2).Value = "Process Time"
    ws.Cells(3, 3).Value = "判斷 RWK 誰最新 + 合併欄用"
    ws.Cells(4, 1).Value = "RWK 表名後綴":       ws.Cells(4, 2).Value = "RWK"
    ws.Cells(4, 3).Value = "工作表名結尾是「空格+這個字」就視為重工表"
    ws.Cells(5, 1).Value = "合併欄名稱":         ws.Cells(5, 2).Value = "Date_WaferID"
    ws.Cells(6, 1).Value = "合併欄分隔符號":     ws.Cells(6, 2).Value = "空格"
    ws.Cells(6, 3).Value = "填「空格」代表一個半形空格，也可填別的字"
    ws.Cells(7, 1).Value = "RWK 獨有 Wafer ID":  ws.Cells(7, 2).Value = "補新列"
    ws.Cells(7, 3).Value = "或填「略過」"

    ws.Cells(9, 1).Value = "填法說明"
    ws.Cells(10, 1).Value = "D 欄：從 D2 開始往下列出要從本表 RWK 帶出的欄位標題，會產生 RWK_<欄名> 新欄"
    ws.Cells(11, 1).Value = "F、G 欄：從第 2 列開始，一列一組，F=來源工作表名、G=該表的欄位標題，會產生 <來源表名>_<欄名> 新欄"
    ws.Cells(12, 1).Value = "B 欄的值可以改；D、F、G 清單中間夾空列沒關係，程式只讀有填字的列（最多讀到第 200 列）"

    On Error Resume Next
    ws.Rows(1).Font.Bold = True
    ws.Columns(1).ColumnWidth = 24
    ws.Columns(2).ColumnWidth = 22
    ws.Columns(3).ColumnWidth = 40
    ws.Columns(4).ColumnWidth = 24
    ws.Columns(6).ColumnWidth = 22
    ws.Columns(7).ColumnWidth = 22
    On Error GoTo 0

    If Not SilentMode Then
        MsgBox "已建立 " & CFG_SHEET & "。" & vbCrLf & _
               "請把 D 欄（RWK 帶出欄位）和 F、G 欄（跨表移植清單）的示範文字換成你的欄位名稱，再執行 RunWaferMerge。", _
               vbInformation, "WaferMerge"
    End If
End Sub


Public Sub RunOnWorkbook(wb As Object)
    Dim i As Long, n As Long
    Dim xNames As Collection
    Dim ws As Object

    Set gLog = New Collection
    On Error GoTo EH

    On Error Resume Next
    Application.ScreenUpdating = False
    On Error GoTo EH

    If Not LoadConfig(wb) Then GoTo Finish

    ' 收集所有「X 表」
    Set xNames = New Collection
    For Each ws In wb.Worksheets
        If IsXSheet(ws.Name) Then xNames.Add ws.Name
    Next ws
    Say "找到 " & xNames.Count & " 張 X 工作表"

    ' ② + ③ + ④
    n = xNames.Count
    For i = 1 To n
        ProcessSheet wb, CStr(xNames.Item(i))
    Next i

Finish:
    WriteLog wb
    On Error Resume Next
    Application.ScreenUpdating = True
    On Error GoTo 0
    If Not SilentMode Then
        MsgBox "整理完成。詳細過程請看工作表 " & LOG_SHEET & "。", vbInformation, "WaferMerge"
    End If
    Exit Sub

EH:
    Say "!! 發生錯誤：" & Err.Number & " " & Err.Description
    Resume Finish
End Sub


'==========================  讀設定  ==========================
Private Function LoadConfig(wb As Object) As Boolean
    Dim ws As Object, r As Long, k As String, v As String

    LoadConfig = False
    Set gRwkCols = New Collection
    Set gTrpSrc = New Collection
    Set gTrpCol = New Collection

    ' 預設值（沒有 Config 表時使用）
    gIdHdr = "Wafer ID"
    gTimeHdr = "Process Time"
    gRwkSuffix = "RWK"
    gKeyHdr = "Date_WaferID"
    gSep = " "
    gAddMissing = True

    Set ws = Nothing
    On Error Resume Next
    Set ws = wb.Worksheets(CFG_SHEET)
    On Error GoTo 0
    If ws Is Nothing Then
        Say "!! 找不到工作表 " & CFG_SHEET & "，無法執行"
        Exit Function
    End If

    For r = 2 To 200
        k = TrimTxt(ws.Cells(r, 1).Value)
        v = TrimTxt(ws.Cells(r, 2).Value)
        If Len(k) > 0 And Len(v) > 0 Then
            '  注意：判斷順序很重要，比較明確的條件要放前面，
            '  否則「RWK 獨有 Wafer ID」也會被「Wafer ID」那條抓走。
            Select Case True
                Case InStr(k, "獨有") > 0:      gAddMissing = (InStr(v, "補") > 0)
                Case InStr(k, "後綴") > 0:      gRwkSuffix = v
                Case InStr(k, "合併欄名") > 0:  gKeyHdr = v
                Case InStr(k, "分隔") > 0
                    If v = "空格" Or v = "space" Then gSep = " " Else gSep = v
                Case InStr(k, "時間欄") > 0:    gTimeHdr = v
                Case Left$(k, 8) = "Wafer ID":  gIdHdr = v
            End Select
        End If
    Next r

    ' ① RWK 帶出欄位（D 欄）
    For r = 2 To 200
        v = TrimTxt(ws.Cells(r, 4).Value)
        If Len(v) > 0 Then gRwkCols.Add v
    Next r

    ' ② 跨表移植清單（F、G 欄）
    For r = 2 To 200
        k = TrimTxt(ws.Cells(r, 6).Value)
        v = TrimTxt(ws.Cells(r, 7).Value)
        If Len(k) > 0 And Len(v) > 0 Then
            gTrpSrc.Add k
            gTrpCol.Add v
        End If
    Next r

    Say "設定：ID 欄=" & gIdHdr & "／時間欄=" & gTimeHdr & "／RWK 後綴=" & gRwkSuffix & _
        "／合併欄=" & gKeyHdr & "／RWK 獨有 Wafer ID=" & IIf(gAddMissing, "補新列", "略過")
    Say "① RWK 帶出欄位 " & gRwkCols.Count & " 個；② 跨表移植 " & gTrpSrc.Count & " 組"
    LoadConfig = True
End Function


'==========================  主流程：處理一張 X 表  ==========================
Private Sub ProcessSheet(wb As Object, shName As String)
    Dim ws As Object, rwk As Object
    Dim hdr As Collection, idx As Collection
    Dim lastCol As Long, lastRow As Long, idCol As Long, timeCol As Long
    Dim i As Long, r As Long, c As Long
    Dim latest As Collection, rwkHdr As Collection
    Dim rwkLastCol As Long, rwkLastRow As Long, rwkIdCol As Long
    Dim added As Long, cname As String, srcName As String, srcCol As String
    Dim vals As Collection, w As String, tgtCol As Long
    Dim hit As Long, miss As Long

    Set ws = wb.Worksheets(shName)
    lastCol = LastHeaderCol(ws)
    Set hdr = HeaderMap(ws, lastCol)
    idCol = MapGetL(hdr, gIdHdr)
    If idCol = 0 Then
        Say "[" & shName & "] 找不到欄位「" & gIdHdr & "」，跳過"
        Exit Sub
    End If
    timeCol = MapGetL(hdr, gTimeHdr)
    lastRow = LastDataRow(ws, idCol)
    Say "[" & shName & "] 原始 " & (lastRow - 1) & " 列 / " & lastCol & " 欄"

    '---------- ② 本表 RWK ----------
    Set rwk = Nothing
    On Error Resume Next
    Set rwk = wb.Worksheets(shName & " " & gRwkSuffix)
    On Error GoTo 0

    If Not rwk Is Nothing Then
        rwkLastCol = LastHeaderCol(rwk)
        Set rwkHdr = HeaderMap(rwk, rwkLastCol)
        rwkIdCol = MapGetL(rwkHdr, gIdHdr)
        If rwkIdCol = 0 Then
            Say "[" & shName & " " & gRwkSuffix & "] 找不到欄位「" & gIdHdr & "」，略過此 RWK 表"
        Else
            rwkLastRow = LastDataRow(rwk, rwkIdCol)
            Set latest = BuildLatest(rwk, rwkHdr, rwkIdCol, rwkLastRow)
            Say "[" & shName & " " & gRwkSuffix & "] " & (rwkLastRow - 1) & " 列 → 去重後 " & latest.Count & " 片"

            ' 2a. 補列：RWK 有、本表沒有的 Wafer ID
            added = 0
            If gAddMissing Then
                Set idx = BuildIndex(ws, idCol, lastRow)
                For i = 1 To latest.Count
                    r = CLng(latest.Item(i))
                    w = TrimTxt(rwk.Cells(r, rwkIdCol).Value)
                    If MapGetL(idx, w) = 0 Then
                        lastRow = lastRow + 1
                        CopyRowByHeader rwk, r, rwkHdr, ws, lastRow, hdr
                        idx.Add lastRow, w
                        added = added + 1
                    End If
                Next i
            End If
            If added > 0 Then Say "[" & shName & "] 補了 " & added & " 列（RWK 有但本表沒有）"

            ' 2b. RWK_<欄名> 新欄
            Set idx = BuildIndex(ws, idCol, lastRow)
            For i = 1 To gRwkCols.Count
                cname = "RWK_" & CStr(gRwkCols.Item(i))
                c = MapGetL(rwkHdr, CStr(gRwkCols.Item(i)))
                If c = 0 Then
                    Say "[" & shName & " " & gRwkSuffix & "] 沒有欄位「" & gRwkCols.Item(i) & "」，跳過"
                Else
                    tgtCol = EnsureColumn(ws, hdr, lastCol, cname)
                    ClearBody ws, tgtCol, lastRow
                    hit = 0
                    Dim j As Long
                    For j = 1 To latest.Count
                        r = CLng(latest.Item(j))
                        w = TrimTxt(rwk.Cells(r, rwkIdCol).Value)
                        Dim tr As Long
                        tr = MapGetL(idx, w)
                        If tr > 0 Then
                            ws.Cells(tr, tgtCol).Value = rwk.Cells(r, c).Value
                            hit = hit + 1
                        End If
                    Next j
                    Say "[" & shName & "] 新欄 " & cname & " 填了 " & hit & " 格"
                End If
            Next i
        End If
    Else
        Say "[" & shName & "] 沒有對應的 " & gRwkSuffix & " 表"
        Set idx = BuildIndex(ws, idCol, lastRow)
    End If

    If idx Is Nothing Then Set idx = BuildIndex(ws, idCol, lastRow)

    '---------- ③ 跨表移植 ----------
    For i = 1 To gTrpSrc.Count
        srcName = CStr(gTrpSrc.Item(i))
        srcCol = CStr(gTrpCol.Item(i))
        If StrComp(srcName, shName, vbTextCompare) <> 0 Then
            cname = srcName & "_" & srcCol
            Set vals = SourceValues(wb, srcName, srcCol)
            If vals Is Nothing Then
                Say "[" & shName & "] 移植來源「" & srcName & "／" & srcCol & "」不存在，跳過"
            Else
                tgtCol = EnsureColumn(ws, hdr, lastCol, cname)
                ClearBody ws, tgtCol, lastRow
                hit = 0: miss = 0
                For r = 2 To lastRow
                    w = TrimTxt(ws.Cells(r, idCol).Value)
                    If Len(w) > 0 Then
                        If MapHas(vals, w) Then
                            ws.Cells(r, tgtCol).Value = vals.Item(w)
                            hit = hit + 1
                        Else
                            miss = miss + 1
                        End If
                    End If
                Next r
                Say "[" & shName & "] 移植欄 " & cname & " 填了 " & hit & " 格，本表有但來源沒有 " & miss & " 片"
            End If
        End If
    Next i

    '---------- ④ 合併欄 ----------
    If timeCol = 0 Then
        Say "[" & shName & "] 找不到時間欄「" & gTimeHdr & "」，不做合併欄"
    Else
        tgtCol = EnsureColumn(ws, hdr, lastCol, gKeyHdr)
        ClearBody ws, tgtCol, lastRow
        hit = 0
        For r = 2 To lastRow
            w = TrimTxt(ws.Cells(r, idCol).Value)
            Dim tx As String
            tx = CellText(ws, r, timeCol)
            If Len(w) > 0 And Len(tx) > 0 Then
                ws.Cells(r, tgtCol).Value = tx & gSep & w
                hit = hit + 1
            End If
        Next r
        Say "[" & shName & "] 合併欄 " & gKeyHdr & " 填了 " & hit & " 格"
    End If

    On Error Resume Next
    ws.Rows(1).AutoFilter
    On Error GoTo 0
End Sub


'==========================  取來源表的值  ==========================
'  值 = 來源表原值，再用「來源表 RWK 最新值」覆蓋
Private Function SourceValues(wb As Object, srcName As String, srcCol As String) As Collection
    Dim ws As Object, rwk As Object
    Dim hdr As Collection, res As Collection, latest As Collection, rwkHdr As Collection
    Dim lastCol As Long, lastRow As Long, idCol As Long, c As Long
    Dim r As Long, i As Long, w As String
    Dim rLastCol As Long, rLastRow As Long, rIdCol As Long, rc As Long

    Set SourceValues = Nothing
    Set ws = Nothing
    On Error Resume Next
    Set ws = wb.Worksheets(srcName)
    On Error GoTo 0
    If ws Is Nothing Then Exit Function

    lastCol = LastHeaderCol(ws)
    Set hdr = HeaderMap(ws, lastCol)
    idCol = MapGetL(hdr, gIdHdr)
    c = MapGetL(hdr, srcCol)
    If idCol = 0 Or c = 0 Then Exit Function
    lastRow = LastDataRow(ws, idCol)

    Set res = New Collection
    For r = 2 To lastRow
        w = TrimTxt(ws.Cells(r, idCol).Value)
        If Len(w) > 0 Then
            If Not IsEmptyCell(ws, r, c) Then
                If Not MapHas(res, w) Then res.Add ws.Cells(r, c).Value, w
            End If
        End If
    Next r

    Set rwk = Nothing
    On Error Resume Next
    Set rwk = wb.Worksheets(srcName & " " & gRwkSuffix)
    On Error GoTo 0
    If Not rwk Is Nothing Then
        rLastCol = LastHeaderCol(rwk)
        Set rwkHdr = HeaderMap(rwk, rLastCol)
        rIdCol = MapGetL(rwkHdr, gIdHdr)
        rc = MapGetL(rwkHdr, srcCol)
        If rIdCol > 0 And rc > 0 Then
            rLastRow = LastDataRow(rwk, rIdCol)
            Set latest = BuildLatest(rwk, rwkHdr, rIdCol, rLastRow)
            For i = 1 To latest.Count
                r = CLng(latest.Item(i))
                w = TrimTxt(rwk.Cells(r, rIdCol).Value)
                If Not IsEmptyCell(rwk, r, rc) Then
                    MapPut res, w, rwk.Cells(r, rc).Value
                End If
            Next i
        End If
    End If

    Set SourceValues = res
End Function


'==========================  RWK 去重：取時間最大那筆  ==========================
'  回傳 Collection：key = Wafer ID，item = 該片最新那筆的列號
Private Function BuildLatest(rwk As Object, rwkHdr As Collection, idCol As Long, lastRow As Long) As Collection
    Dim res As Collection, best As Collection
    Dim r As Long, timeCol As Long, w As String
    Dim tv As Double, bv As Double, br As Long

    Set res = New Collection
    Set best = New Collection
    timeCol = MapGetL(rwkHdr, gTimeHdr)

    For r = 2 To lastRow
        w = TrimTxt(rwk.Cells(r, idCol).Value)
        If Len(w) > 0 Then
            If timeCol > 0 Then
                tv = TimeRank(rwk.Cells(r, timeCol).Value, rwk, r, timeCol)
            Else
                tv = r        ' 沒有時間欄就用「越下面越新」
            End If
            br = MapGetL(res, w)
            If br = 0 Then
                res.Add r, w
                best.Add tv, w
            Else
                bv = CDbl(best.Item(w))
                '  時間相同時取比較下面那一列
                If tv >= bv Then
                    MapPut res, w, r
                    MapPut best, w, tv
                End If
            End If
        End If
    Next r
    Set BuildLatest = res
End Function


'  把儲存格轉成可比大小的數值。日期值直接用序列值；純文字則盡量解析。
Private Function TimeRank(v As Variant, ws As Object, r As Long, c As Long) As Double
    Dim s As String, d As Date
    TimeRank = -1

    If IsEmpty(v) Then Exit Function

    If IsNumeric(v) And Not VarType(v) = vbString Then
        TimeRank = CDbl(v)
        Exit Function
    End If

    s = Trim$(CStr(v))
    If Len(s) = 0 Then Exit Function
    s = Replace(s, "T", " ")
    s = Replace(s, "  ", " ")
    On Error Resume Next
    d = CDate(s)
    If Err.Number = 0 Then
        TimeRank = CDbl(d)
        Err.Clear
        On Error GoTo 0
        Exit Function
    End If
    Err.Clear
    On Error GoTo 0

    ' 最後手段：把數字全部串起來當作可比較的字串（MM/DD hh:mm:ss 沒有年份時仍可比）
    Dim i As Long, ch As String, digits As String
    For i = 1 To Len(s)
        ch = Mid$(s, i, 1)
        If ch >= "0" And ch <= "9" Then digits = digits & ch
    Next i
    If Len(digits) > 0 And Len(digits) <= 15 Then TimeRank = Val(digits)
End Function


'  合併欄要用的時間文字：優先用儲存格顯示的內容（所見即所得）
Private Function CellText(ws As Object, r As Long, c As Long) As String
    Dim s As String
    On Error Resume Next
    s = Trim$(ws.Cells(r, c).Text)
    On Error GoTo 0
    If Len(s) = 0 Or InStr(s, "###") > 0 Then
        On Error Resume Next
        ws.Columns(c).AutoFit
        s = Trim$(ws.Cells(r, c).Text)
        On Error GoTo 0
    End If
    If Len(s) = 0 Or InStr(s, "###") > 0 Then s = Trim$(CStr(ws.Cells(r, c).Value & ""))
    CellText = s
End Function


'==========================  小工具  ==========================
Private Function IsXSheet(nm As String) As Boolean
    Dim s As String
    s = nm
    If Right$(s, Len(gRwkSuffix) + 1) = " " & gRwkSuffix Then Exit Function
    If s = CFG_SHEET Or s = LOG_SHEET Then Exit Function
    If Left$(s, 3) = "00_" Or Left$(s, 3) = "01_" Or Left$(s, 3) = "99_" Then Exit Function
    IsXSheet = True
End Function


Private Function LastHeaderCol(ws As Object) As Long
    Dim c As Long, blanks As Long
    c = 0: blanks = 0
    Do
        c = c + 1
        If Len(TrimTxt(ws.Cells(1, c).Value)) = 0 Then
            blanks = blanks + 1
        Else
            blanks = 0
            LastHeaderCol = c
        End If
    Loop Until blanks >= 25 Or c > 1000
End Function


Private Function LastDataRow(ws As Object, idCol As Long) As Long
    Dim r As Long, blanks As Long
    r = 1: blanks = 0
    LastDataRow = 1
    Do
        r = r + 1
        If Len(TrimTxt(ws.Cells(r, idCol).Value)) = 0 Then
            blanks = blanks + 1
        Else
            blanks = 0
            LastDataRow = r
        End If
    Loop Until blanks >= 50 Or r > 300000
End Function


Private Function HeaderMap(ws As Object, lastCol As Long) As Collection
    Dim c As Long, s As String, res As Collection
    Set res = New Collection
    For c = 1 To lastCol
        s = TrimTxt(ws.Cells(1, c).Value)
        If Len(s) > 0 Then
            If Not MapHas(res, s) Then res.Add c, s
        End If
    Next c
    Set HeaderMap = res
End Function


Private Function BuildIndex(ws As Object, idCol As Long, lastRow As Long) As Collection
    Dim r As Long, w As String, res As Collection
    Set res = New Collection
    For r = 2 To lastRow
        w = TrimTxt(ws.Cells(r, idCol).Value)
        If Len(w) > 0 Then
            If Not MapHas(res, w) Then res.Add r, w
        End If
    Next r
    Set BuildIndex = res
End Function


'  取得（必要時建立）指定標題的欄；lastCol 會被更新
Private Function EnsureColumn(ws As Object, hdr As Collection, lastCol As Long, cname As String) As Long
    Dim c As Long
    c = MapGetL(hdr, cname)
    If c > 0 Then
        EnsureColumn = c
        Exit Function
    End If
    lastCol = lastCol + 1
    ws.Cells(1, lastCol).Value = cname
    On Error Resume Next
    ws.Cells(1, lastCol).Font.Bold = True
    ws.Cells(1, lastCol).Interior.Color = RGB(226, 239, 218)
    On Error GoTo 0
    hdr.Add lastCol, cname
    EnsureColumn = lastCol
End Function


Private Sub ClearBody(ws As Object, c As Long, lastRow As Long)
    If lastRow >= 2 Then ws.Range(ws.Cells(2, c), ws.Cells(lastRow, c)).ClearContents
End Sub


'  依「欄位標題」把來源列搬到目標列（只搬兩邊都有的欄位）
Private Sub CopyRowByHeader(src As Object, sr As Long, srcHdr As Collection, _
                            tgt As Object, tr As Long, tgtHdr As Collection)
    Dim i As Long, nm As String, sc As Long, tc As Long
    Dim keys() As String, n As Long
    n = srcHdr.Count
    For i = 1 To n
        sc = CLng(srcHdr.Item(i))
        nm = TrimTxt(src.Cells(1, sc).Value)
        tc = MapGetL(tgtHdr, nm)
        If tc > 0 Then
            tgt.Cells(tr, tc).Value = src.Cells(sr, sc).Value
            On Error Resume Next
            tgt.Cells(tr, tc).NumberFormat = src.Cells(sr, sc).NumberFormat
            On Error GoTo 0
        End If
    Next i
End Sub


Private Function IsEmptyCell(ws As Object, r As Long, c As Long) As Boolean
    Dim v As Variant
    v = ws.Cells(r, c).Value
    If IsEmpty(v) Then
        IsEmptyCell = True
    ElseIf VarType(v) = vbString Then
        IsEmptyCell = (Len(Trim$(CStr(v))) = 0)
    End If
End Function


Private Function TrimTxt(v As Variant) As String
    If IsEmpty(v) Then
        TrimTxt = ""
    Else
        TrimTxt = Trim$(CStr(v))
    End If
End Function


'---- Collection 當作 Map 用 ----
Private Function MapHas(c As Collection, k As String) As Boolean
    Dim v As Variant
    On Error Resume Next
    v = c.Item(k)
    MapHas = (Err.Number = 0)
    Err.Clear
    On Error GoTo 0
End Function

Private Function MapGetL(c As Collection, k As String) As Long
    Dim v As Variant
    On Error Resume Next
    v = c.Item(k)
    If Err.Number = 0 Then MapGetL = CLng(v)
    Err.Clear
    On Error GoTo 0
End Function

Private Sub MapPut(c As Collection, k As String, v As Variant)
    On Error Resume Next
    c.Remove k
    Err.Clear
    On Error GoTo 0
    c.Add v, k
End Sub


'---- LOG ----
Private Sub Say(s As String)
    If gLog Is Nothing Then Set gLog = New Collection
    gLog.Add s
End Sub

Private Sub WriteLog(wb As Object)
    Dim ws As Object, i As Long
    On Error Resume Next
    Set ws = Nothing
    Set ws = wb.Worksheets(LOG_SHEET)
    If ws Is Nothing Then
        Set ws = wb.Worksheets.Add(, wb.Worksheets(wb.Worksheets.Count))
        ws.Name = LOG_SHEET
    End If
    ws.Cells.ClearContents
    ws.Cells(1, 1).Value = "WaferMerge 執行紀錄"
    For i = 1 To gLog.Count
        ws.Cells(i + 2, 1).Value = CStr(gLog.Item(i))
    Next i
    ws.Columns(1).ColumnWidth = 90
    On Error GoTo 0
End Sub
