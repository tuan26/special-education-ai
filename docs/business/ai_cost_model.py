"""AI cost model for one center (default 40 children).

Analysis tool, not production code. Every input below is an ASSUMPTION to be validated
by the experiments in docs/business/ai-cost-model.md section 5. Run:

    python3 docs/business/ai_cost_model.py > /tmp/ai-cost.md
"""

USD_TO_VND = 26_000          # assumption, update before budgeting
CHILDREN = 40
PRICE_PER_CHILD_VND = (59_000, 79_000)

# Usage assumptions per child per month (validate with branch interviews Q-01, Q-05, Q-07)
SESSIONS_PER_CHILD = 20
NOTES_PER_SESSION = 1.5
AUDIO_MIN_PER_NOTE = 1.0
RERECORD_RATE = 0.10         # share of notes recorded twice
LLM_OVERHEAD = 0.10          # retries + quality sampling for evals

# LLM list prices, USD per 1M tokens (input, output) - Anthropic pricing page snapshot
# 2026-11-03, looked up 2026-12-01. Must be re-checked before budgeting.
MODELS = {
    "Haiku 5.5": (0.10, 0.50),
    "Sonnet 5.5": (2.00, 10.00),
    "Opus 5.5": (4.00, 20.00),
}

# STT price scenarios, USD per audio minute - UNVERIFIED placeholders, need real quotes/tests
STT_SCENARIOS = {"Thấp": 0.003, "Trung bình": 0.006, "Cao": 0.016}

notes = CHILDREN * SESSIONS_PER_CHILD * NOTES_PER_SESSION
calls_extract = notes * (1 + RERECORD_RATE)
audio_min = calls_extract * AUDIO_MIN_PER_NOTE

# task id: (name, release, calls per center per month, input tokens, output tokens incl. reasoning)
TASKS = {
    "T2": ("Trích xuất ghi chú giọng nói", "R2", calls_extract, 3_500, 1_600),
    "T3": ("Phân loại quan sát của phụ huynh", "R3", CHILDREN * 4, 1_200, 400),
    "T4": ("Phân tích tiến bộ hằng tuần", "R4", CHILDREN * 4.3, 8_000, 2_500),
    "T5": ("Nháp báo cáo tuần cho phụ huynh", "R4", CHILDREN * 4.3, 6_000, 2_000),
    "T6": ("Nháp đánh giá tháng cho chuyên gia", "R4", CHILDREN * 1, 12_000, 3_500),
    "T7": ("Nháp IEP do AI hỗ trợ (chu kỳ 3 tháng)", "R4", CHILDREN / 3, 25_000, 8_000),
}

MIXES = {
    "A · Tiết kiệm (toàn bộ Haiku 5.5)": {t: "Haiku 5.5" for t in TASKS},
    "B · Đề xuất khởi điểm (Sonnet 5.5 chỉ cho nháp IEP)": {
        **{t: "Haiku 5.5" for t in TASKS}, "T7": "Sonnet 5.5"},
    "B+ · Nâng cấp nếu eval yêu cầu (Sonnet 5.5 cho T4, T6, T7)": {"T2": "Haiku 5.5", "T3": "Haiku 5.5", "T5": "Haiku 5.5",
                              "T4": "Sonnet 5.5", "T6": "Sonnet 5.5", "T7": "Sonnet 5.5"},
    "C · Chất lượng cao": {"T2": "Sonnet 5.5", "T3": "Sonnet 5.5", "T5": "Sonnet 5.5",
                           "T4": "Opus 5.5", "T6": "Opus 5.5", "T7": "Opus 5.5"},
}


def task_cost(task_id, model):
    _, _, calls, tin, tout = TASKS[task_id]
    pin, pout = MODELS[model]
    return calls * (tin * pin + tout * pout) / 1e6 * (1 + LLM_OVERHEAD)


def num(x, decimals=0):
    """Vietnamese number format: '.' thousands separator, ',' decimal separator."""
    s = f"{x:,.{decimals}f}"
    return s.replace(",", "_").replace(".", ",").replace("_", ".")


def vnd(usd):
    return num(usd * USD_TO_VND)


def main():
    print(f"### Khối lượng mỗi tháng — trung tâm {CHILDREN} trẻ\n")
    print("| Chỉ số | Giá trị |\n|---|---|")
    print(f"| Buổi học | {num(CHILDREN * SESSIONS_PER_CHILD)} |")
    print(f"| Lượt ghi nhận bằng giọng nói | {num(notes)} (+{RERECORD_RATE:.0%} ghi lại = {num(calls_extract)} lượt xử lý) |")
    print(f"| Phút ghi âm gửi STT | {num(audio_min)} |")
    for tid, (name, rel, calls, *_ ) in TASKS.items():
        if tid != "T2":
            print(f"| {name} ({rel}) | {num(calls, 1)} lượt |")

    print("\n### Token và chi phí theo tác vụ (USD/tháng/trung tâm, đã gồm "
          f"{LLM_OVERHEAD:.0%} dự phòng retry/eval)\n")
    print("| Tác vụ | Release | Lượt | Token vào/lượt | Token ra/lượt | Haiku 5.5 | Sonnet 5.5 | Opus 5.5 |")
    print("|---|---|---|---|---|---|---|---|")
    for tid, (name, rel, calls, tin, tout) in TASKS.items():
        costs = " | ".join(num(task_cost(tid, m), 2) for m in MODELS)
        print(f"| {tid} {name} | {rel} | {num(calls)} | {num(tin)} | {num(tout)} | {costs} |")

    print("\n### Chi phí STT (USD và đồng/tháng/trung tâm)\n")
    print("| Kịch bản giá (chưa kiểm chứng) | USD/phút | USD/tháng | đồng/tháng | đồng/trẻ/tháng |")
    print("|---|---|---|---|---|")
    for name, p in STT_SCENARIOS.items():
        c = audio_min * p
        print(f"| {name} | {num(p, 3)} | {num(c, 2)} | {vnd(c)} | {vnd(c / CHILDREN)} |")

    rev_lo, rev_hi = (CHILDREN * p for p in PRICE_PER_CHILD_VND)
    print("\n### Tổng chi phí AI theo tổ hợp model (STT kịch bản Trung bình)\n")
    print("| Tổ hợp | Giai đoạn | LLM USD | STT USD | Tổng đồng/trung tâm | Đồng/trẻ | % doanh thu (59k–79k/trẻ) |")
    print("|---|---|---|---|---|---|---|")
    stt = audio_min * STT_SCENARIOS["Trung bình"]
    for mix, assign in MIXES.items():
        for label, rels in (("R2–R3", {"R2", "R3"}), ("R4 đầy đủ", {"R2", "R3", "R4"})):
            llm = sum(task_cost(t, m) for t, m in assign.items() if TASKS[t][1] in rels)
            total = llm + stt
            tv = total * USD_TO_VND
            print(f"| {mix} | {label} | {num(llm, 2)} | {num(stt, 2)} | {vnd(total)} | {vnd(total / CHILDREN)} | "
                  f"{num(tv / rev_hi * 100, 1)}%–{num(tv / rev_lo * 100, 1)}% |")


if __name__ == "__main__":
    main()
