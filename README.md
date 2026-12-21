# Kitchen Preview 廚房預見｜Kitchen Project UAT

管理資訊系統期末報告 Vibe Coding 專案。使用實際商品參考照，將使用者廚房照片模擬成廚具配置，支援四款實售門板色、品牌浮水印與 Wix 商品頁導購。

[開啟課堂 UAT](https://cat-prozac-app-loved.trycloudflare.com)（暫時網址，主持人的電腦與服務需保持開啟）。

## 執行 UAT

需要 Node.js 22 以上，以及已使用 ChatGPT 帳號登入的 Codex CLI。使用帳號方案用量，仍受方案限制；不需要設定付費 API 金鑰。

```sh
git clone https://github.com/kuanpo-chao/kitchen-project-uat.git
cd kitchen-project-uat/kitchen-uat
codex login
npm start
```

開啟服務印出的本機網址，預設為 http://127.0.0.1:4182 。無須安裝 npm 套件。會員登入目前使用模擬會員，尚未接上 Wix 正式會員驗證。

## 課堂公開展示

本機服務可透過 Cloudflare Quick Tunnel 暫時提供公開 HTTPS 網址：

```sh
cloudflared tunnel --url http://127.0.0.1:4182
```

取得網址後，在本機 `kitchen-uat/.env` 設定 `UAT_PUBLIC_ORIGIN=https://實際取得的網址.trycloudflare.com`，再重新啟動 UAT。只能填入來源，不包含結尾斜線與路徑。服務只接受指定公開來源與本機來源，公開會員 cookie 使用 Secure。

電腦、Codex 登入狀態、UAT 與連線工具都需保持運作。每次重建連線網址可能改變，需同步更新設定。這是短期展示，並非永久上線服務；持有網址的人可以操作模擬會員並消耗主持人的方案用量。

完整驗收與 Wix 串接範圍見 [操作說明](kitchen-uat/README.md)。目前缺少尺寸、正式參考照片或商品連結的型號會明確顯示待補，避免生成未經確認的商品。

## 驗證

```sh
cd kitchen-uat
npm test
```

功能測試使用模擬 AI 回應；實際出圖品質仍需以真實照片驗收。
