"""Find the private Telegram chat that sent a one-time pairing code."""
import getpass
import json
import secrets
import urllib.request

token = getpass.getpass("Bot Token（隱藏輸入）: ").strip()
code = secrets.token_hex(6)
input(f"請在手機私人聊天傳給自己的 Bot：{code}，再按 Enter ")
try:
    with urllib.request.urlopen(
        f"https://api.telegram.org/bot{token}/getUpdates", timeout=15
    ) as response:
        updates = json.load(response)["result"]
except (OSError, ValueError, KeyError):
    raise SystemExit("查詢失敗，請確認 Token 及網路。") from None
for update in updates:
    message = update.get("message", {})
    chat = message.get("chat", {})
    if message.get("text") == code and chat.get("type") == "private":
        print("私人 Chat ID（僅貼入 GitHub Secrets）", chat["id"])
        break
else:
    raise SystemExit("找不到配對碼，請重新執行。")
