export const examples = {
  basic: {
    name: '審核流程',
    code: `flowchart TD
    A([開始]) --> B[提交申請]
    B --> C{資料是否完整？}
    C -->|是| D[進行審核]
    C -->|否| E[補齊資料]
    E --> B
    D --> F([完成])`,
  },
  groups: {
    name: '分組與服務',
    code: `flowchart LR
    subgraph client[使用者端]
        A[瀏覽器] --> B[送出請求]
    end
    subgraph server[服務端]
        subgraph processing[處理流程]
            C{驗證成功？} -->|是| D[處理資料]
        end
        C -->|否| E[回傳錯誤]
    end
    B --> C
    D --> F((完成))
    G[獨立節點]`,
  },
  branches: {
    name: '多行與分支',
    code: `graph LR
    A["收到訂單<br/>確認付款"] --> B{有庫存？}
    B -->|有| C[安排出貨]
    B -->|無| D[通知補貨]
    D -.-> B
    C ==> E((完成))`,
  },
  sequence: {
    name: '多代理時序圖',
    code: `sequenceDiagram
    autonumber
    participant U as User
    participant O as Orchestrator
    participant L as Lead Agent
    participant N as NeMo Evaluator
    participant P as Policy Engine
    participant D as Domain Agent
    participant G as Tool Gateway

    U->>O: Submit request
    O->>N: Input validation
    N-->>O: Pass / Block

    O->>L: Start swarm task
    L->>L: Generate task plan
    L->>N: Evaluate plan relevance and scope
    N-->>L: Evaluation signals

    loop Each proposed delegation
        L->>P: Authorize agent and task scope
        P-->>L: Allow / Verify / Deny
        alt Authorized
            L->>D: Delegate scoped task
            D->>G: Propose tool call
            G->>P: Authorize exact operation
            P-->>G: Policy decision
            alt Allowed
                G-->>D: Sanitized tool result
            else Rejected
                G-->>D: Denied with reason
            end
            D-->>L: Result and evidence
        else Not authorized
            L->>L: Replan or reject delegation
        end
    end

    L->>O: Aggregated result
    O->>N: Output validation
    N-->>O: Pass / Revise / Block
    O-->>U: Final response`,
  },
  erd: {
    name: '電商實體關聯圖 (ERD)',
    code: `erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ ORDER_ITEM : contains
    PRODUCT ||--o{ ORDER_ITEM : "ordered in"

    CUSTOMER {
        string id PK
        string name
        string email UK
    }
    ORDER {
        string id PK
        string customer_id FK
        date created_at
        string status
    }
    ORDER_ITEM {
        string id PK
        string order_id FK
        string product_id FK
        int quantity
    }
    PRODUCT {
        string id PK
        string sku UK
        string title
        decimal price
    }`,
  },
  class: {
    name: '物件類別圖 (Class)',
    code: `classDiagram
    class Order {
        +String id
        +Date createdAt
        +calculateTotal() Decimal
    }
    class OrderItem {
        +int quantity
        +Decimal unitPrice
    }
    class Payment {
        <<interface>>
        +pay(amount) bool
    }
    class CreditCardPayment {
        +String cardLast4
        +pay(amount) bool
    }
    Order "1" *-- "1..*" OrderItem : contains
    Payment <|.. CreditCardPayment
    Order --> Payment : uses`,
  },
  state: {
    name: '訂單狀態機 (State)',
    code: `stateDiagram-v2
    [*] --> Pending
    Pending --> Paid : 付款成功
    Pending --> Cancelled : 逾時取消
    Paid --> Shipped : 安排出貨
    Shipped --> Delivered : 買家簽收
    Delivered --> [*]
    Cancelled --> [*]`,
  },
  gantt: {
    name: '專案甘特圖 (Gantt)',
    code: `gantt
    title 產品發佈排程
    dateFormat YYYY-MM-DD
    section 設計與規劃
        需求確認           :done, des1, 2026-01-01, 5d
        原型設計           :active, des2, after des1, 7d
    section 開發與測試
        核心功能開發       :dev1, after des2, 12d
        整合測試與上線     :qa1, after dev1, 5d`,
  },
  pie: {
    name: '流量來源圓餅圖 (Pie)',
    code: `pie showData
    title 網站流量來源佔比
    "自然搜尋" : 45
    "直接造訪" : 25
    "社群分享" : 18
    "外部推薦" : 12`,
  },
  gitGraph: {
    name: '分支開發流程 (Git Graph)',
    code: `gitGraph
    commit id: "init"
    branch feature/erd
    checkout feature/erd
    commit id: "add parser"
    commit id: "add tests"
    checkout main
    merge feature/erd tag: "v1.1"
    commit id: "release"`,
  },
  mindmap: {
    name: '系統架構心智圖 (Mindmap)',
    code: `mindmap
  root((Mermaid Studio))
    編輯器
      即時預覽
      檔案匯入
      範例範本
    匯出格式
      PNG
      SVG
      draw.io
      Excalidraw
    圖表類型
      流程與時序
      ERD 與類別圖
      甘特與心智圖`,
  },
  timeline: {
    name: '產品里程碑時間軸 (Timeline)',
    code: `timeline
    title Mermaid Studio 演進歷程
    2026 Q1 : 流程圖預覽 : PNG / SVG 匯出
    2026 Q2 : 時序圖支援 : draw.io / Excalidraw 匯出
    2026 Q3 : ERD 支援 : 全圖表類型覆蓋`,
  },
  journey: {
    name: '使用者旅程圖 (Journey)',
    code: `journey
    title 建立並分享系統架構圖
    section 撰寫
      開啟編輯器: 5: 工程師
      貼上 Mermaid 程式碼: 5: 工程師
    section 調整與匯出
      縮放檢查預覽: 4: 工程師
      匯出至 draw.io 微調: 5: 工程師, PM`,
  },
  quadrant: {
    name: '優先級象限圖 (Quadrant)',
    code: `quadrantChart
    title 功能優先級評估
    x-axis 低投入 --> 高投入
    y-axis 低影響 --> 高影響
    quadrant-1 策略投入
    quadrant-2 快速見效
    quadrant-3 低優先
    quadrant-4 重新評估
    ERD 支援: [0.35, 0.85]
    全圖表覆蓋: [0.65, 0.90]
    自訂主題: [0.45, 0.55]
    離線匯出: [0.25, 0.72]`,
  },
  xychart: {
    name: '月營收趨勢圖 (XY Chart)',
    code: `xychart-beta
    title "季度營收成長 (萬元)"
    x-axis [Q1, Q2, Q3, Q4]
    y-axis "營收" 0 --> 120
    bar [45, 68, 82, 110]
    line [40, 62, 78, 105]`,
  },
  kanban: {
    name: '開發任務看板 (Kanban)',
    code: `kanban
    Todo
      task1[支援更多圖表範例]
    In Progress
      task2[全 Mermaid 語法支援]
    Done
      task3[新增 ERD 預覽與匯出]`,
  },
} as const;
