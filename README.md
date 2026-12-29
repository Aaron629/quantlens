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

回測規格（首版見文末）：收盤後產生訊號，最早以次一交易日可成交的價格執行。明訂持有與再平衡規則、部位上限、費用、稅金、滑價，以及股利、停牌、下市櫃與現金的處理方式。使用相同日期與報酬計算基礎，比較大盤及等權重基準。報告年化報酬、夏普比率的計算假設、最大回撤、週轉率與交易筆數。交易執行決策不得使用未來價格。禁止實際下單。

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
- [ ] QL-004 本機資料湖：寫入 Bronze／Silver Delta 資料，使用 DuckDB 或 delta-rs 讀取，確認重跑具冪等性，並執行結構與品質檢查。Phase 2A 儲存架構與契約見 [DATA_PLATFORM.md](docs/DATA_PLATFORM.md)；2B 本機 Bronze Delta 匯入已實作，下一任務 2C 為 Silver 日線標準化與 merge。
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

## 五級技術評級 v1

手機版將綜合評級和原策略篩選分開。以回看日期收盤後可用的資料計算，四捨五入至整數，再以 20、40、60、80 為升級下限，依序為強力賣出、賣出、觀望、買進、強力買進。分數尚未經回測校準，不代表機率。短線至少 35 筆、波段至少 120 筆。每組內取等權平均。

| 因子 | 短線 / 波段權重 | 訊號 |
|---|---|---|
| 趨勢 | 20 / 35 | 5、10、20 或 20、60、120 日均線排列，快線五日斜率，依 DI 方向計入 ADX14 |
| 動能 | 30 / 20 | 簡單平均 RSI6 或 14、MACD 柱正負、KD9 相對位置 |
| 量能 | 25 / 15 | 依漲跌方向計量比、OBV 淨變動方向 |
| 價格結構 | 15 / 10 | 布林通道位置、突破前高或跌破前低（收盤） |
| 相對強弱 | 10 / 20 | 相對加權指數及同主題其他個股日等權組合的報酬差 |

量能、突破及報酬差用 5 或 20 日。風險另列 RSI、月線乖離、ATR14 占收盤百分比。原始未還原行情可能受除權息影響。輸入依日期升冪對齊，格式見 web/ratings.js。執行 `node tests/ratings.test.js` 驗證分界及合成行情。

手機首頁維持短線帶量突破、波段均線兩種策略。列表顯示達標情況，展開查看逐項比較。量比採前五日均量，達標以未四捨五入的數值判斷。

## 六板塊年度快照

在根目錄執行 `uv run --locked python -m quantlens.snapshot`，或加上 `--end 2026-12-21`。從台灣當年元旦抓取 FinMind TaiwanStockPrice 的 36 檔個股和 TAIEX。支援 `--reuse` 重用相同日期區間已成功的個別快照。單檔可用 `python -m quantlens.finmind --code 3558`。名單依 web/universe.js，2026-12-21 已核對 TaiwanStockInfo，含上櫃神準。

原始回應保留在 data/bronze/finmind。未通過行情及交易日對齊檢查時不替換成品。全零無交易列略過，指標按各股有效交易筆數計算。網頁按「匯入行情」讀入 data/quantlens-日期.json，僅存目前瀏覽器，清除網站資料可移除。請勿把行情放入 web 或 Git。首頁自動同步盤後行情，開年未累積 31 筆時尚不能匯入。

36 檔版相對強弱改用同主題其他五檔每日等權報酬串接，剔除當天或前一交易日無報價的成分。此定義取代單一參考股，可能改變評級。年初沒有前一年暖機資料，波段需 120 筆有效日線。結果為未還原權息的研究快照。

## 盤後自動更新

手機開啟、回到前景、恢復連線或保持開啟時會檢查行情。依台北時間 16:00 切換可用日期，直接從 FinMind 取得近一年 TAIEX 與 36 檔日線。先核對指數最新交易日，新交易日才批次下載。尚未更新則前景每 30 分鐘再查，失敗後 10 分鐘重試。「立即更新」可要求重新下載同日修訂資料。行情只存在該瀏覽器。首次同步前不呈現模擬評級。匯入僅作備援，不能取代較新的快照。

GitHub Actions 的 Daily FinMind check 在台灣週一至週五 16:17、19:17 排程檢查相同資料，可能延遲。摘要只含檔數、日期和狀態。沒有發佈行情或推送到裝置。休市與整批延遲無法僅由指數日期區分。上游限流、網路失敗、交易日期不齊時保留先前快照。執行 node tests/daily.test.js 可離線測試，node scripts/check-daily.js 會連線讀取行情。

響應式版面依視窗寬度排列個股。720px 起兩欄，1040px 起篩選移至側欄，1360px 起三欄，1740px 起四欄。手機維持單欄。桌面與平板的迷你走勢圖顯示近 30 筆收盤價。

## 多策略篩選（quant-261221-011）

每個模式可選一項策略，瀏覽器分別保存策略和週期。「最近一次符合」依選定板塊與策略搜尋。策略使用截至所選日的未還原行情，不改變五級評分。以下門檻尚未經樣本外驗證。交叉指前日不高於、當日嚴格高於，均線採簡單平均。

- 短線預設帶量突破。新增 RSI（6 或 14 日漲幅合計占絕對變動合計的百分比，平盤取 50）向上穿越 30、KD（9,3,3，初值 50）前日 D ≤ 20 且 K 向上穿越 D、MACD（12,26,9，首筆收盤初始化快慢 EMA，至少 35 筆）DIF 向上穿越訊號線。
- 波段預設均線多頭排列。新增 MA5 向上穿越長均線、收盤向上穿越布林上軌（含當日均價加兩倍母體標準差）、趨勢回檔（收盤重新站上 MA5 且 MA5 高於長均線）。長均線及通道可選 20 或 30 日。

## 策略回測（quant-261221-012）

載入行情後展開「策略回測」，設定期間、持有天數與成本，按「執行回測」。八項策略共用板塊和回看截止日，各自採上次選擇的參數。點選策略列可核對每日淨值走勢及成交紀錄。這是歷史模擬，沒有下單功能。

- 使用截止日內的日線，先累積 35 筆供所有策略暖機，至少需要 37 筆。近 60 或 120 日指收盤至收盤的報酬區間數，歷史不足會縮短。選股範圍內日曆或大盤數值不一致時停止。訊號函數只接收當日為止的資料。
- 每檔分配初始淨值的 1/N，獨立複投，可持有零碎股，不調回等權，不借貸，現金無息。空手時收盤觸發，下一有量日收盤買入，等待和持倉時不重複買進。買進後第 H 個交易日收盤賣出，無量順延，賣出當晚可再次產生訊號。預設 H 為 5。末日不強制平倉。未模擬漲跌停排隊、最低手續費或實際下單限制。
- 買賣價為收盤價乘以 1 加或減單邊滑價。買入股數為現金除以含手續費買價，賣出金額扣除手續費及賣出稅。預設單邊滑價 0.05%、手續費 0.1425%、賣出稅 0.3%，皆為可改的研究假設。持倉按收盤價計值，不預扣賣出成本。勝率為獲利平倉筆數除以平倉總筆數。
- 淨報酬含未實現損益。年化為期末與期初淨值比的 252/區間數 次方減一。夏普為日簡單報酬平均除以樣本標準差乘 √252，無風險利率取零，零波動不顯示。最大回撤為每日相對歷史最高淨值跌幅的最大值。雙邊週轉率為買賣成交額總和除以期間平均淨值。
- 大盤採 TAIEX，等權基準為同一組股票期初等額買進持有，均以相同起迄收盤價、不扣成本計算。行情未還原權息，不計股利，未重建歷史成分或下市清算，可能有存活者偏差。不可據此推論未來績效。
- 離線驗證使用 node tests/backtest.test.js。下一步以含權息事件的歷史資料核對成交與基準差異。

## Cloudflare DEV 自動部署（quant-261221-013）

GitHub Actions 的 QuantLens checks 使用同一份 ci.yml。PR 執行 Ruff、pytest、三組 Node 測試、Wrangler 打包預演與驗站腳本自測。只有 main 的 push 或手動選 main 執行工作流程，在 test 成功後才會進入 deploy-dev。部署序列化，開始前核對 main 最新提交。每日行情檢查維持獨立。

1. 在 GitHub Actions 的 repository secrets 或 DEV environment secrets 設定 CLOUDFLARE_ACCOUNT_ID 和 CLOUDFLARE_API_TOKEN。使用僅限目標帳戶的 Workers Scripts 編輯權限。不要提交 Token 或個人 Wrangler 登入檔。DEV 環境建議限制只允許 main 部署。
2. 合併後在 Actions 查看 deploy-dev。缺少憑證會明確失敗。修復後從 QuantLens checks 選 Run workflow，指定 main 重跑。手動執行 main 也會部署。
3. 發布後 scripts/check-dev.sh 比對首頁和 web 下所有檔案，最多嘗試五輪。若驗證失敗，已發布版本不會自動回滾。必要時將修正或還原提交透過 PR 合併至 main，重新部署並驗證。

## 手機盤前通知（quant-261222-001）

先在 Telegram 的 @BotFather 使用 /newbot 建立測試 Bot，開啟與新 Bot 的私人聊天並按 Start。從專案目錄執行 python3 scripts/telegram-chat.py，依提示在本機隱藏輸入 Token 並傳送一次性配對碼。請勿將 Token 或聊天識別碼提交到 Git。

1. 在 GitHub 的 Settings → Secrets and variables → Actions 新增 Repository secrets：UAT_TELEGRAM_BOT_TOKEN、UAT_TELEGRAM_CHAT_ID。
2. 在 Actions → QuantLens pre-open → Run workflow 選 main，確認手機鎖定時可收到測試文字。若聊天靜音或手機未授權通知，請先調整 Telegram 設定。預設的「UAT 測試通知」不傳行情。
3. 確認測試效果並審核後，另設正式 TELEGRAM_BOT_TOKEN、TELEGRAM_CHAT_ID，最後在 Actions 的 Variables 新增 PREOPEN_ENABLED，值為 true。刪除變數即可停用。正式與測試使用各自 Bot 和配對資料。

台北時間週一至週五 08:30 觸發，Actions 可能排隊，09:00 起停止發送。依證交所年度行事曆排除例假日，無法預知臨時停市。只使用前一交易日收盤行情，36 檔全部通過日期與評級檢查後，將短線或波段達「強力買進」的股票合為一則訊息。無符合者不發。每個排程只允許第一次執行發送，重跑不補送。工作流程未保存 Telegram 訊息或原始行情。

### 手動驗證正式通知（quant-261222-002）

在 Actions → QuantLens pre-open → Run workflow 選 main，預設 UAT。以下兩種正式測試都必須設定 PREOPEN_ENABLED=true 和正式 Secrets，會向正式聊天室發送標有【測試】的訊息，不受盤前時段限制。開關關閉或憑證缺漏時工作失敗，不會改用 UAT 憑證。

- 正式環境設定檢查：直接送固定文字，驗證正式開關與 Telegram 通道。
- 正式盤前分析試跑：依台北時間 16:00 切換行情截止日，跳過休市日，核對最新完整交易日並掃描 36 檔。即使零檔符合也發送測試摘要。資料過期或不完整時停止。

手動成功僅證明設定和通道可用。請於下一個交易日確認事件為 schedule 的執行紀錄。定時通知維持 08:30 至 09:00 前及零檔不發的限制。


### 排程隔離診斷（quant-261222-003）

12/22 上午未查到盤前 schedule 執行紀錄，凌晨手動正式行情試跑成功。新增 `.github/workflows/schedule-test.yml`，在台北時間 12/22 13:00–16:55 每五分鐘安排一次，不抓行情、不傳送通知、不使用 Secrets。手動執行僅驗證診斷程式本身；正式驗收需查看 Schedule Diagnostic 的 `schedule` 事件及實際 UTC、台北執行時間。若仍無紀錄，保留證據並續查 GitHub 排程。驗證後移除診斷 Workflow（Cron 為無年份的暫時設定），不得把診斷成功等同正式盤前推播成功。


### 排程重新註冊診斷（quant-261222-004）

12/22 14:11 手動 Schedule Diagnostic 成功，但仍未查到自動 schedule 執行紀錄。Repository Actions permissions 已確認允許所有 actions 與 reusable workflows。暫時將 Cron 改為 `3-58/5 * * * *`，排除指定日期與時段限制，於每小時第 3、8、13 至 58 分觸發。合併後查看自動事件；此設定每日持續執行，驗證後立即停用或移除診斷 Workflow。不變更正式通知或行情程式。若仍無自動紀錄，續查排程註冊、Actor 及 GitHub 排程服務，不將手動成功當成自動觸發成功。


### Cloudflare 排程 POC（quant-261222-005）

新增獨立的 `quantlens-schedule-poc` Worker，設定 UTC 每五分鐘觸發。初版僅記錄 Cloudflare 提供的排定時間與實際進入 handler 的時間，不存取行情、不打 GitHub API、不發 Telegram，也不開放 HTTP 網址。實測三個連續時槽均在分鐘第 54 秒排定，handler 約 400–469 ms 後開始；後續將理論 Cron 分鐘、Cloudflare 排定時間與 handler 延遲分開記錄。既有 `quantlens-dev` 網站設定與正式排程不變。

- 本機：`node tests/schedule-poc.test.mjs`；打包預演：`npx --yes wrangler@4.86.0 deploy --dry-run --config workers/schedule-poc/wrangler.jsonc`。
- 經審核合併後，至 Actions → Cloudflare Schedule POC → Run workflow，選 `main` 與 `start`，才會部署獨立 Worker（使用既有 DEV Cloudflare Secrets；若權限不足先確認範圍，不擴權）。不隨 main push 部署 POC。
- 到 Cloudflare Dashboard → Workers & Pages → quantlens-schedule-poc → Observability 查看 `SCHEDULE_DIAGNOSTIC`，比對 `nominal_at_taipei`、`scheduled_at_taipei`、`started_at_taipei`、`cron_offset_ms` 與 `handler_delay_ms`。Cron 變更最多可能需約 15 分鐘傳播，從確認生效後計數。初步驗收目標：至少 3 個連續五分鐘時槽均有紀錄；缺漏或異常延遲據實記錄，這不是 SLA。
- 驗證完成或無需繼續時，從同一 GitHub workflow 手動選 `stop`，將此 Worker 的 Cron 設為空陣列；確認 Cloudflare Trigger 已移除。不要在停止後再次執行 start，除非需要新測試。既有 GitHub Schedule Diagnostic 也應另行停用或移除。
- 下一階段待確認 POC 才接 GitHub workflow_dispatch 並設計正式通知冪等性及時間窗；本次不建立或傳送任何新憑證。


### Cloudflare 外部 Dispatch 診斷（quant-261222-006）

在既有隔離 Worker 加入 GitHub workflow dispatch，Worker 程式將 API 目標固定為 `.github/workflows/cloudflare-dispatch-test.yml`。接收 workflow 僅記錄 event、source 與 UTC 收件時間，不抓行情、不讀 Telegram Secrets、不發通知。Worker 使用 Cloudflare Secret `GITHUB_ACTIONS_TOKEN` 呼叫 GitHub API；Token 不得放入 Wrangler 設定或 Git。

建立 fine-grained personal access token 時只選 `Aaron629/quantlens`，Repository permissions 僅給 Actions: Read and write。到 Cloudflare Dashboard 的 `quantlens-schedule-poc` → Settings → Variables and Secrets 新增 Secret `GITHUB_ACTIONS_TOKEN`。完成後才合併並從 Cloudflare Schedule POC 手動選 `start` 重新部署。驗收一筆自動執行的 Cloudflare Dispatch Diagnostic，確認 source 為 `cloudflare-schedule-poc`；隨即在 Cloudflare Schedule POC 選 `stop`，避免每五分鐘持續消耗 Actions。`Actions: Read and write` 是 repository 層級權限，GitHub 無法把 Token 再限縮至單一 workflow；本階段靠 Worker 寫死診斷 endpoint 隔離正式流程。因此 Token 必須只選單一 repository、設定短效期並妥善保存在 Cloudflare Secret。正式切換另開任務。


### Cloudflare 正式盤前排程（quant-261223-001）

以已驗證的 `quantlens-schedule-poc` Worker 承接正式外部排程。Cron 改為 UTC 週一至週五 00:30（台北 08:30），並 dispatch `.github/workflows/preopen-cloudflare.yml`。GitHub 原生 schedule 及兩支暫時診斷 workflow 移除，避免雙重觸發。Worker 技術名稱暫時保留 POC，後續如需改名須先確認 Cloudflare 權限及 Secret 是否保留。

正式接收 workflow 只接受 `source=cloudflare-preopen`，且仍受 `PREOPEN_ENABLED=true`、08:30–08:59 台北時間、交易日曆、行情完整性與零檔不發限制。固定 concurrency 將重複 dispatch 依序處理；同一 UTC 日（在 08:30 台北與台北日期相同）若已有較早執行紀錄，後續執行成功結束但略過通知。任何第一次執行失敗也不自動補送，避免 Telegram 已接收但 GitHub 未能確認時重複通知。

合併不會自動啟用正式 Cron。部署前先確認 Cloudflare Secret `GITHUB_ACTIONS_TOKEN` 尚有效、正式 Telegram Secrets 及 `PREOPEN_ENABLED=true` 已設定，再於 Actions → Cloudflare Pre-open Scheduler 手動選 `main`、`start`。需要停用時選 `stop`；Cron 變更可能需要數分鐘傳播。手動 UAT、正式設定檢查與正式盤前分析試跑仍保留在 QuantLens pre-open。


### 單一帳戶持股與交易帳本（quant-261223-002）

新增裝置本機的買進／賣出交易帳本，股票代碼以字串保存以保留 ETF 前導零。持股由交易日期順序依移動加權平均成本推導；買進費稅加入成本，賣出費稅自收入扣除，禁止在任一歷史時間點賣超。持股股數大於零時出現在「實際持有」，全部賣出後退出持有區但保留交易歷史。

交易資料只寫入瀏覽器 `localStorage` 的 `ql.portfolio.v1`，不包含在 Git、Cloudflare 或行情快照。支援 JSON 匯出及覆蓋式匯入；清除瀏覽器資料前必須先匯出備份。本版為單一帳戶，只處理買進、賣出、手續費與交易稅，未處理股利、股票股利、分割、減資或跨券商庫存。

「實際持有」篩選目前只對已有行情的股票顯示評級。名單外持股仍顯示股數、平均成本與成本總額，但標示尚未載入行情，不計算市值及未實現損益。下一任務再將裝置持股代碼安全納入行情同步。


### 正式排程限時整合驗收（quant-261224-001）

保留正式工作日 08:30 Cron；追加 2026-12-24 台北 17:45（UTC 09:45）單次驗收 Cron。Worker 僅在當日 17:45–18:14 接受測試觸發，使用正式接收 workflow、正式 Telegram 通道及標示【測試】的盤後試跑（即使零檔也發送），不放寬正式盤前時段，其他年份不 dispatch。測試重跑不送。此測試不是盤前正式通知。合併後需手動 start 部署；確認 Worker 日誌、GitHub run 與手機訊息後，移除測試 Cron 和限時邏輯，再重新部署。若錯過時間窗，須另行安排新驗收時段。


### 限時驗收完成與清理（quant-261224-002）

2026-12-24 驗收通過：台北 17:45:20 Cloudflare scheduled event，17:45:21 GitHub Actions 建立 run，17:45:38 Telegram API 接受測試訊息；使用者確認手機收到。詳見 [Run 51558528311](https://github.com/Aaron629/quantlens/actions/runs/51558528311)。移除限時測試 Cron、source、通知模式及專用測試，恢復正式 08:30（UTC 00:30）唯一 Cron、原盤前時段和交易日／零訊號規則。合併後需手動 start 重新部署；下一交易日確認正式模式。驗收的是自動整合試跑，不等同正式盤前模式已實測。

## Silver 個股日線（quant-261224-005）

先匯入 Bronze，再執行 `uv run --locked python -m quantlens.silver`。預設讀取 `data/lake/bronze/raw_stock_prices/`，輸出至 `data/lake/silver/stock_daily_prices/`；本機測試可用 `--bronze`、`--silver` 指定目錄。沿用既有 `deltalake` 與 `pyarrow`，沒有新增相依。

輸入的所有 capture 先完成檢查，才以一筆 Delta 交易發佈 Silver；相同股日保留最新觀測時間，舊 capture 不能覆蓋新版，同時間不同內容會報錯。完全為零的無交易列留在 Bronze，不寫入 Silver；TAIEX 留待獨立指數表。`adjusted_close` 保持 null，不能將原始收盤價視作還原價。此流程只支援本機單寫入者，尚未與即時擷取或通知串接；Bronze 與 Silver 之間沒有跨表原子提交。合成樣本驗證：`uv run --locked ruff check .`、`uv run --locked pytest -q`。

## Bronze Delta 匯入（quant-261224-004）

在專案根目錄執行 `uv sync --locked`。新增 `deltalake`（delta-rs 讀寫與 MERGE）及 `pyarrow`（明確欄位型別與表格資料交換），版本由 uv.lock 鎖定。無需 Spark。

```sh
uv run --locked python -m quantlens.bronze data/bronze/finmind/2330_2016-01-01_2026-11-30.json
uv run --locked python -m quantlens.bronze data/bronze/finmind/*.json
```

以上輸入須先存在；預設輸出 `data/lake/bronze/raw_stock_prices/`，可用 `--table` 指定另一個本機目錄。先驗證全部檔案再寫入；輸出僅有 input_files、inserted、updated、unchanged 計數（後三項按唯一 capture 計）。相同查詢及原始文字的 SHA-256 一致時不新增列；同一 envelope 重跑連 Delta 版本也不變。不同回應保留修訂，後續相同回應重新出現時只更新 latest_observed_at。檔案內 raw_response 原樣保存。

目前是手動匯入、單寫入者的本機研究流程。若要保留每次擷取版本，請在既有 FinMind JSON 被下一次同區間擷取覆寫前先匯入；Phase 2D 再整合自動擷取與增量管線。不要同時執行兩次匯入、不要上傳本機資料表。未做真實行情覆蓋、Silver 或正式通知切換。離線驗證：`uv run --locked ruff check .`、`uv run --locked pytest -q`。

## 盤前訊號快照（quant-261229-001）

正式盤前通知以最近已完成交易日為基準，逐檔列出分數、原始收盤價、單日漲跌幅及成交張數。排程只對實際入選名單輸出 schema_version=1 的 JSON 快照，包含策略版本、基準日、股票代碼、評分及基準行情；同一份物件產生 Telegram 文字。GitHub Actions artifact 以 run ID 命名、保留 90 天，供短期回查；尚非永久績效資料庫。快照不含個人交易紀錄，不代表成交價、還原價或即時報價。後續建立長期持久化與 5／20／60 交易日追蹤時，應先處理留存期限與交易日計算。
