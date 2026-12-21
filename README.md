# QuantLens — 專案規格與代理程式指引

> 版本：0.1.0 規劃基準 | 2026-11-30
> 狀態：QL-001 至 QL-003 已驗證，先完成 [Android 盤後分析 MVP](docs/ROADMAP.md)，研究線從 QL-004 接續。

## 1. 專案目標

QuantLens 是個人台股研究平台，也是學習機器學習的專案。建立可重現的流程，涵蓋金融資料擷取、特徵建構、訓練、評估、推論、回測及研究網站。優先理解機器學習的數學與實驗方法，避免讓基礎設施過於複雜。預測結果僅供研究，並不代表保證報酬、合理價值或自動交易指令。禁止自動下單。

## 2. 必須遵守的架構決策

- 優先交付手機盤後分析，保留本機機器學習研究能力與平台可攜性。V1 必須能在無 Databricks、AWS 或付費雲端服務的情況下執行。V2 將分析流程移轉至 Databricks，驗證端到端結果是否一致。保留 V1 的可執行性。
- 目標硬體：Windows x64、Intel Core Ultra 5 125H、16 GB RAM（可用 15.7 GB）、Intel Arc 整合式 GPU、約 174 GB 可用磁碟空間。初期僅使用 CPU，訓練採 4–8 個執行緒，訓練程序目標記憶體為 4–6 GB，專案磁碟空間預算為 30 GB。這些是暫定預算，尚未實測上限。
- Python 3.12 搭配 uv、Git、HTTPX、pandas/NumPy、Polars、DuckDB、delta-rs（`deltalake`）、PyArrow、scikit-learn、XGBoost、MLflow、pytest、Ruff、Jupyter。鎖定彼此相容的相依套件版本。初期在 Windows 原生環境執行，WSL2 可選用。
- 後續使用 FastAPI、PostgreSQL、Next.js/React、Docker Compose，有需要時才引入 PyTorch。V0.1 無須使用 Kafka、Kubernetes、Spark 叢集或 GPU。
- 讓業務邏輯獨立於儲存、排程與實驗追蹤後端。僅在實際整合處使用精簡的介面，避免為假設中的需求建立抽象層，或重複建置處理引擎。

## 3. 產品需求

市場範圍為台灣上市與上櫃股票。以下為使用者定義的六個初始板塊及暫定的 36 檔種子股票。匯入前，先與公司主檔核對代碼與名稱。板塊標籤採主題分類，與官方分類不同，支援多對多關聯。

| 板塊 | 初始股票代碼 |
|---|---|
| 半導體 | 2330, 2454, 3034, 2379, 2303, 3711 |
| AI伺服器 | 2317, 2382, 3231, 6669, 2356, 2376 |
| 電動車 | 2201, 2258, 1536, 1532, 3665, 2231 |
| 電源能源 | 2308, 2301, 1519, 1513, 1503, 1504 |
| 金融 | 2881, 2882, 2891, 2886, 2884, 2892 |
| 網通 | 2345, 6285, 3596, 3558, 5388, 3704 |

分開管理公司母體、個人自選清單與訓練母體。網站最終須支援搜尋股票、新增或移除自選股、調整自選股順序、新增或重新命名或刪除板塊、將股票歸入多個板塊，以及依板塊篩選。移除自選股時須保留歷史股價及實驗紀錄。新增股票時，檢查歷史資料涵蓋範圍，並在符合條件時回補資料及執行推論，無須強制重新訓練。保存變更，初始資料只匯入一次，且不得覆寫使用者的編輯。明確標示缺漏或過時的預測。初期將多檔股票合併訓練同一個模型，單一股票實驗僅供流程基本測試。有充分理由時，再將訓練母體擴大到 200–500 檔股票，若有可用資料，也納入過去已下市或下櫃的股票。

## 4. 架構

```mermaid
flowchart TD
  A[金融資料 API] --> B[Python 資料擷取]
  B --> C[Bronze 原始 Delta 資料]
  C --> D[Silver 標準化 Delta 資料]
  D --> E[Gold 特徵與標籤]
  E --> F[CPU 訓練與評估]
  F --> G[MLflow 實驗與產出物]
  G --> H[批次推論]
  E --> H
  H --> I[預測結果 Delta 資料表]
  F --> J[回測]
  I --> K[應用程式資料庫]
  J --> K
  K --> L[FastAPI]
  L --> M[Next.js 網站]
```

研究線 V0.1 以可重現的本機研究輸出驗收。手機 MVP 先用靜態頁面讀取盤後結果。DuckDB 用於嵌入式分析查詢，應用程式的交易型資料庫另行規劃。依需求使用 Polars 或 pandas 轉換資料，並以 delta-rs 寫入 Delta 資料。使用基本資料表並測試相容性，避免假設所有 Delta 協定功能都能互通。實測確認有需求後再做分割或叢集配置。本機 MLflow 可使用本機 SQLite 後端及產出物目錄，並應確認已安裝版本的 CLI 與設定方式。後續由 PostgreSQL 儲存使用者設定、自選清單，以及已發布的預測快照。分析作業失敗時，網站仍應能以最近一次成功產出的快照繼續運作。

## 5. 建議的儲存庫結構

```text
quantlens/
  AGENTS.md
  README.md
  pyproject.toml
  uv.lock
  .python-version
  .env.example
  .gitignore
  configs/                 # watchlist_seed.yaml、training.yaml、local.yaml
  src/quantlens/
    ingestion/
    storage/
    features/
    models/
    evaluation/
    pipelines/
    backtesting/           # 有需要時建立
  notebooks/               # 供探索與學習，正式流程的邏輯不可只放在這裡
  tests/
  docs/                    # 架構、資料字典、實驗、移轉
  data/                    # bronze、silver、gold，由 Git 忽略
  apps/                    # 後續建立
  deployments/             # 後續建立
```

僅建立目前任務所需的檔案。採用 src 目錄結構、含型別註記的函式、明確的設定、結構化日誌及固定的隨機種子。不得將機密資訊、受授權限制的原始資料、模型產出物、.venv、本機資料庫或可識別個人的資訊納入 Git。未經核准，不得推送至遠端或建立遠端資源。

## 6. 資料契約

優先考慮 FinMind，並使用臺灣證券交易所（TWSE）、證券櫃檯買賣中心（TPEx）及公開資訊觀測站（MOPS）驗證與補充資料。實作前確認 API 可用性、驗證方式、配額、歷史涵蓋範圍、價格調整的定義及授權條款。不得捏造市場資料，或在未說明的情況下以原始價格取代調整後價格。測試使用明確標示為合成資料的測試樣本。保存資料來源、擷取時間戳記、請求參數及結構描述版本，並遮蔽權杖。處理逾時、有限次數重試、速率限制、分頁（如適用）、空回應及結構描述變更。依 Asia/Taipei 時區判定交易日，並使用交易所行事曆。

P0：公司主檔、每日開高低收量（OHLCV）、公司行動、調整後價格或總報酬資料、市場基準、交易行事曆。P1：月營收、財務報表、估值比率。P2：法人買賣、融資融券資料。P3：新聞。候選 FinMind 資料集包括 TaiwanStockInfo、TaiwanStockPrice、TaiwanStockPriceAdj、TaiwanStockDividendResult、TaiwanStockPER、TaiwanStockMonthRevenue。使用前須確認名稱及存取權限。

| 邏輯資料表 | 資料粒度／鍵值 | 必要內容 |
|---|---|---|
| reference.companies | stock_id | 公司名稱、市場、可取得的上市櫃及下市櫃日期 |
| reference.sectors | sector_id | 板塊名稱 |
| reference.company_sectors | stock_id, sector_id | 主題板塊歸屬 |
| reference.trading_calendar | trade_date | 是否開市 |
| bronze.raw_stock_prices | 來源／請求／紀錄識別資訊 | 原始回應、資料來源與沿革 |
| bronze.raw_corporate_actions | 來源／事件識別資訊 | 原始事件 |
| silver.stock_daily_prices | stock_id, trade_date | open、high、low、close、volume、adjusted_close、source、ingested_at，支援時加入 adjusted_open |
| gold.technical_features | stock_id, as_of_date, feature_version | 數值特徵 |
| gold.stock_labels | stock_id, as_of_date, horizon | future_return、label、label_end_date |
| gold.training_dataset | stock_id, as_of_date, dataset_version | 特徵與標籤 |
| ml.predictions | stock_id, as_of_date, model_version, horizon | probability、generated_at、資料時效 |
| ml.evaluation_metrics | run_id, split, metric | 指標值與資料集版本 |
| ml.backtest_results / trades | run_id 與事件識別資訊 | 績效與交易執行明細 |

邏輯名稱先對應本機路徑，後續對應至 Unity Catalog。透過測試及具冪等性的合併或更新插入（merge/upsert）確保唯一性，避免依賴 Delta 強制執行主鍵約束。檢查開高低收是否一致、價格是否為正、成交量是否非負，並驗證日期、重複資料、缺漏與公司行動。保留可復原的原始資料。財務基本面資料應採實際公開時間戳記，以免使用會計期間結束日或後續修訂資料，造成歷史特徵洩漏未來資訊。

## 7. 機器學習研究設計

第一個模型為 `stock_direction_classifier_v1`。在第 t 個交易日收盤後，預測 20 個交易日後（t+20）的調整後收盤價是否高於第 t 日的調整後收盤價。標籤定義為 R = P(t+20)/P(t)-1，若 R>0，則 y=1，否則 y=0。缺少未來觀測值時保留空值，禁止歸為類別 0。依交易所行事曆計算，避免在資料缺漏或停牌時，直接將觀測資料位移 20 列。價格調整方法須確保只使用當時可取得的資訊，並記錄股利與股票分割的處理方式。這項研究目標無法直接視為可執行的收盤到收盤交易報酬。

初始候選特徵（15 項）：return_1d/5d/20d/60d、ma_ratio_5/20/60、volatility_20d/60d、rsi_14、volume_ratio_20、drawdown_60d、intraday_range、market_return_20d、relative_strength_20d。在資料字典中定義確切公式、起算所需的歷史期數及空值處理方式。所有特徵都必須在預測時間點以前或當下取得。從 X 排除未來報酬、標籤及未來時間戳記。使用 sklearn Pipeline，只以訓練資料擬合前處理步驟。若無法取得市場基準資料，先採用部分特徵，並記錄省略項目，禁止捏造資料。

學習順序：DummyClassifier（先驗機率／多數類別基準）、NumPy 邏輯斯迴歸練習（sigmoid、二元交叉熵、梯度、正則化）、sklearn LogisticRegression、DecisionTree、RandomForest、XGBoost。使用相同的資料切分及特徵比較各模型。以 CPU 訓練，固定隨機種子，限制調參範圍，避免平行交叉驗證占用過多運算資源。後續加入 SHAP 解釋（不作因果推論）、用於預期報酬的迴歸模型，並另行研究估值。完成基準模型後，再考慮 PyTorch 或深度學習。分類器的機率無法直接解讀為預期報酬或合理價格。

驗證方式：對所有股票採用相同日期界線，按時間順序切分。暫定 2016–2022 年為訓練集、2023–2024 年為驗證集、2025–2026 年為測試集，測試截至最近已可取得完整標籤的日期。僅在資料涵蓋範圍有需要時調整日期，並在評估前記錄。剔除標籤結束日跨越下一個資料切分界線的樣本，後續再採用擴展視窗的逐步向前驗證。禁止用測試集調參。考量標籤期間重疊與存活者偏差。記錄各類別占比、準確率、精確率、召回率、F1、ROC-AUC、Brier 分數及校準情形。明確處理僅含單一類別的資料集切分。記錄 MLflow 執行 ID、程式碼提交版本、資料集快照、特徵版本、切分界線、參數、隨機種子、評估指標、產出物及套件版本。不得承諾達到特定準確率或獲利。

回測留待後續實作：收盤後產生訊號，最早以次一交易日可成交的價格執行。明訂持有與再平衡規則、部位上限、費用、稅金、滑價，以及股利、停牌、下市櫃與現金的處理方式。使用相同日期與報酬計算基礎，比較大盤及等權重基準。報告年化報酬、夏普比率的計算假設、最大回撤、週轉率與交易筆數。交易執行決策不得使用未來價格。禁止實際下單。

## 8. 研究路線圖與驗收

目前開發順序以 [手機 MVP 路線圖](docs/ROADMAP.md) 為準。以下保留研究任務的原始編號和驗收條件。

| 版本 | 交付項目 |
|---|---|
| V0.1 | 本機機器學習實驗環境：資料、特徵、基準模型、評估、MLflow、簡易研究輸出 |
| V0.2 | 研究應用程式：可儲存及編輯的自選清單、板塊、API、介面、預測與回測 |
| V1.0 | 獨立執行版本：可重現的環境設定、視需要使用 Docker Compose、排程、每日擷取與推論、定期重新訓練、故障處理 |
| V2.0 | Databricks 移轉與效能基準測試，另行驗證 Free Edition 的可行性 |
| V3.0 | 進階量化研究：迴歸、估值、深度學習、新聞分析 |

### Sprint 01 — 依序執行

- [x] QL-001 專案初始化：檢查現有儲存庫與工具。若尚未初始化 uv Python 套件，則進行初始化，並補齊 README、忽略規則及最小基本測試。驗證套件匯入與測試。保留既有成果，避免覆寫。
- [x] QL-002 資料來源研究：驗證 FinMind 存取方式及價格調整的定義，記錄限制與備援方案。程式碼不得包含憑證。
- [x] QL-003 歷史資料擷取：取得 2330 的每日資料，初期以可取得的 2016 年起資料為目標。保存原始回應，測試使用測試樣本。驗證重跑及錯誤處理。
- [ ] QL-004 本機資料湖：寫入 Bronze／Silver Delta 資料，使用 DuckDB 或 delta-rs 讀取，確認重跑具冪等性，並執行結構與品質檢查。
- [ ] QL-005 探索性資料分析：檢查涵蓋範圍、缺漏、公司行動，以及價格和報酬的分布。
- [ ] QL-006 特徵與標籤：實作僅使用當時可取得資訊的特徵函式、依交易行事曆建立標籤，並測試是否有資料洩漏。
- [ ] QL-007 基準模型：依時間順序切分資料，計算 DummyClassifier 評估指標。
- [ ] QL-008 邏輯斯迴歸：說明數學原理，完成 NumPy 學習練習及 sklearn 模型。
- [ ] QL-009 評估：產出保留資料集的評估指標與預測，並記錄限制。單一股票的結果不足以作為投資依據。
- [ ] QL-010 MLflow：記錄可重現的實驗，儲存及載入模型，並在最新一筆符合條件的特徵資料上驗證批次推論。

Sprint 01 驗收條件：完成一條可重現的端到端本機流程。若可存取，使用真實來源資料。Silver 層不得有重複鍵值，也不得發生未來資訊洩漏。須完成有效的保留資料集評估，並保存模型與推論輸出。如因資料來源存取問題無法取得真實資料，標記為受阻，並另行展示僅用測試樣本進行的基本測試。下一個 Sprint 擴大股票母體，並進行樹模型比較、回測及研究介面開發。

## 9. Databricks 移轉（延後）

Sprint 01 期間不得安裝或配置 Databricks。獨立版本可運作後，凍結一份資料快照及基準結果。僅在有需要時，實作平台專用的儲存、實驗追蹤及作業轉接介面。將原始資料、清理後資料及特徵移轉至 Unity Catalog，驗證結構與數值。在支援的運算環境上執行相同的模型程式碼並使用相同的相依套件，測試受管 MLflow、模型持久化、批次推論、作業及發布。屆時確認 Free Edition 對外部 API 存取、外部整合、配額及排程的限制。如果無法直接擷取資料，評估改由外部擷取，並明確列為部分移轉。除非另獲核准，應用層維持在 Databricks 之外。

一致性測試涵蓋資料列數、鍵值、空值、在已記錄的容許誤差內一致的特徵值、完全一致的標籤、使用同一模型產出物取得的推論機率、分別重新訓練所得的模型指標、回測結果，以及端到端流程是否成功。量測實際執行時間、可觀測的記憶體峰值、成本或配額使用量，以及可靠性。完成測試後才能宣稱結果等同。保留回復至獨立執行版本的能力。

## 10. Codex 作業規則

1. 進行任何變更前，先閱讀本檔並檢查儲存庫狀態。若有既有檔案發生衝突，先回報並協調處理，避免直接覆寫。
2. 一次處理一項任務。編輯前，以繁體中文簡要說明需求、計畫與新概念。程式碼識別名稱與技術文件可使用英文。
3. 優先提供簡單且可執行的實作，避免先搭建過多框架。說明每個相依套件的用途。Notebook 用於學習，可重複使用的邏輯放入模組。
4. 編輯後執行相關測試與程式碼檢查。回報實際執行的指令、結果、變更檔案、限制及下一步。未執行的測試不得聲稱已執行。
5. 使用付費服務、執行破壞性操作、對外部署、異動憑證、進行重大架構變更或大量新增相依套件之前，先取得同意。不得使用雇主的資源。
6. 隨工作進度更新 README 與任務清單，並記錄決策。已授權在 QuantLens 建立開發分支、執行測試、提交並推送開發分支及建立 Pull Request。變更標籤、評估方法或投資假設時須明確告知。
7. 使用者希望透過專案學習機器學習。實作各模型時，須說明公式、輸入、輸出及驗證方法。
8. 已授權 Codex 審查 QuantLens PR 並合併至 main。先核對完整差異、權限、資料正確性與測試，發現風險或漏洞就暫停合併，修正後重新審查。僅在最新提交的相關測試與 CI 通過、無未解風險且符合分支保護規則時合併。提交變動須重審。不得直接推送 main。第 5 點仍適用，合併不包含部署授權。

## 11. 首次初始化紀錄（已完成，勿重跑）

僅從 QL-001 開始。檢查 `git status`、Python、Git、uv 是否可用，以及現有專案檔案。若缺少 uv，回報情況並提供安裝指引，避免假設必須使用 WSL。條件適合時，在空白儲存庫中以 `uv init --package --python 3.12` 初始化。僅加入當前任務所需的最少相依套件（視需要加入 pytest、Ruff 與初期資料工具），較重的套件留待相應任務再加入。驗證 `uv run python --version`、套件匯入及 `uv run pytest`。呈現結果後暫停，等待審查，再進行 QL-002。此階段不建置網站、不使用雲端或 Docker，也不訓練模型。

## 12. QL-002 資料來源研究

- [x] QL-002：查證 FinMind 存取條件、還原股價語意與備援來源。
- [x] QL-003：匯入 2330 自 2016 年起可取得的原始日成交資料。

2026-12-01 在 WSL Ubuntu 對 FinMind v4 API 進行無權杖探測，查詢 2330 的 2016-01-04 至 2016-01-08。TaiwanStockPrice 回傳 HTTP 200，共 5 筆，日期涵蓋該區間的 5 個交易日。回應包含 date、stock_id、open、max、min、close、Trading_Volume、Trading_money、spread 和 Trading_turnover。這次只驗證短區間，完整歷史覆蓋留待 QL-003。TaiwanStockPriceAdj 回傳 HTTP 400，訊息指出免費層級無權使用。[FinMind 快速入門](https://finmind.github.io/en/quickstart/) · [資料集文件](https://finmind.github.io/tutor/TaiwanMarket/Technical/)

FinMind 定價頁列出的免費配額為未登入每小時 300 次、註冊驗證後每小時 600 次，免費方案限非商業使用。還原股價需 Backer 或 Sponsor。資料發布或再利用前須核對個別資料集的授權與原始提供機關。[方案與配額](https://finmind.github.io/en/Pricing/) · [資料授權](https://finmind.github.io/Disclaimer/)

FinMind 的還原價以最新交易日為基準，向歷史回溯套用除權息、減資、分割等事件因子。因此早期價格可能在新事件發生後變動。若後續使用還原價做研究，須保存資料快照與擷取時間，驗證特徵只使用預測時點可得的資訊，並確認股利處理是否符合總報酬定義。[還原股價技術文件](https://finmind.github.io/tutor/TaiwanMarket/Technical/#taiwanstockpriceadj-backersponsor)

QL-003 優先採用 FinMind 原始日成交資料。上市原始行情以證交所個股日成交作為查核和備援，上櫃行情使用櫃買中心個股日成交。還原價缺少時保留空值，依賴還原價的標籤與評估須等還原方法驗證後再執行。若日後自行還原，須另取得可追溯的公司行動資料並驗證事件生效日與因子。[證交所個股日成交](https://accessibility.twse.com.tw/zh/trading/historical/stock-day.html) · [櫃買中心個股日成交](https://www.tpex.org.tw/zh-tw/mainboard/trading/info/stock-pricing.html) · [櫃買中心除權息](https://www.tpex.org.tw/zh-tw/announce/market/ex/cal.html)

## 13. QL-003 歷史資料擷取

在專案根目錄執行 `uv run --locked python -m quantlens.finmind --end 2026-11-30`。預設從 2016-01-01 開始，結束日未指定時以台北時間的前一天為準。指定固定結束日可重跑相同區間。

實測擷取 2330 的 2,657 筆原始日成交資料，回傳日期為 2016-01-04 至 2026-11-30。檔案保存在 `data/bronze/finmind/2330_2016-01-01_2026-11-30.json`，包含原始回應文字、來源、查詢參數、擷取時間及結構版本。同一區間成功重跑會原子替換檔案，失敗時保留先前結果。此次未逐日比對交易所行事曆。

`uv run --locked pytest -q` 共 4 項通過，`uv run --locked ruff check .` 通過。研究線下一項為 QL-004 本機資料湖。

手機預覽可在根目錄執行 `python -m http.server 3000 --directory web`，開啟 http://localhost:3000/。預設使用模擬資料。Android 安裝需 HTTPS 與瀏覽器支援，篩選偏好只存於目前瀏覽器。
