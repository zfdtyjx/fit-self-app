# -*- coding: utf-8 -*-
# v3 轻量补丁新增的内置训练计划（只通过补丁下发，保持内置 plans.json 基线不变）
PLANS = [
    {
        "id": "hotel_bodyweight",
        "name": "出差酒店徒手 15 分钟",
        "tag": "徒手 · 15分钟",
        "desc": "不用器械、不吵楼下：热身 + 全身徒手 + 核心，房间或宿舍就能练。",
        "style": "strength",
        "bpm": 112,
        "builtin": True,
        "items": [
            {"ex": "Jumping_Jacks", "sets": 1, "target": 45, "rest": 30},
            {"ex": "Bodyweight_Squat", "sets": 3, "target": 15, "rest": 45},
            {"ex": "Incline_Push-Up", "sets": 3, "target": 12, "rest": 60},
            {"ex": "Butt_Lift_Bridge", "sets": 3, "target": 15, "rest": 45},
            {"ex": "Plank", "sets": 3, "target": 40, "rest": 45},
            {"ex": "Dead_Bug", "sets": 2, "target": 12, "rest": 30},
            {"ex": "Childs_Pose", "sets": 1, "target": 40, "rest": 0}
        ]
    },
    {
        "id": "office_stretch",
        "name": "久坐肩颈腰背放松",
        "tag": "拉伸 · 8分钟",
        "desc": "坐久站久都适合：颈肩、胸、腰臀、腿后侧依次拉开，随时插空做一遍。",
        "style": "stretch",
        "bpm": 72,
        "builtin": True,
        "items": [
            {"ex": "Side_Neck_Stretch", "sets": 1, "target": 25, "rest": 10},
            {"ex": "Chest_And_Front_Of_Shoulder_Stretch", "sets": 1, "target": 30, "rest": 10},
            {"ex": "Cat_Stretch", "sets": 1, "target": 35, "rest": 10},
            {"ex": "Seated_Glute", "sets": 1, "target": 35, "rest": 10},
            {"ex": "Seated_Floor_Hamstring_Stretch", "sets": 1, "target": 35, "rest": 10},
            {"ex": "Childs_Pose", "sets": 1, "target": 40, "rest": 10},
            {"ex": "Upward_Stretch", "sets": 1, "target": 25, "rest": 0}
        ]
    }
]
