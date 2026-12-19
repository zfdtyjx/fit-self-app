#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
自健 FitSelf 数据构建脚本
数据源：开源项目 free-exercise-db (https://github.com/yuhonas/free-exercise-db, 公有领域/Unlicense)
用途：下载开源动作库 -> 清洗、翻译、补充节奏(BPM)与组次建议 -> 生成 app/assets/www/data/exercises.json
抖音数据来自 douyin_links.json（仅标题 + 原视频链接，不下载视频）。
用法：python3 scripts/crawl_open.py [--extra extra_v2.py]
"""
import json, os, sys, urllib.request, importlib.util

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_URL = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json"
IMG_BASE = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/"
OUT = os.path.join(ROOT, "app/assets/www/data/exercises.json")
CACHE = "/tmp/free_exercise_db.json"

MUSCLES = {
    "abdominals": "腹直肌", "hamstrings": "腘绳肌", "quadriceps": "股四头肌", "shoulders": "肩部",
    "chest": "胸大肌", "triceps": "肱三头肌", "biceps": "肱二头肌", "lats": "背阔肌",
    "middle back": "中背部", "calves": "小腿", "lower back": "下背部", "forearms": "前臂",
    "glutes": "臀大肌", "traps": "斜方肌", "adductors": "内收肌", "abductors": "外展肌",
    "neck": "颈部",
}
EQUIP = {
    "body only": "徒手", "barbell": "杠铃", "dumbbell": "哑铃", "cable": "绳索", "machine": "器械",
    "kettlebells": "壶铃", "bands": "弹力带", "e-z curl bar": "曲杆", "exercise ball": "健身球",
    "medicine ball": "药球", "foam roll": "泡沫轴", "other": "其他",
}
GROUPS = {
    "chest": "胸", "back": "背", "legs": "腿", "shoulders": "肩", "arms": "手臂",
    "core": "核心", "cardio": "有氧", "stretch": "拉伸",
}
LEVELS = {"beginner": "入门", "intermediate": "进阶", "expert": "高手"}

# 字段: db_id, 中文名, 分组, 模式(reps/time), BPM, 每多少次/拍, 建议组数, 目标(次/秒), 组间休息(秒), 要点, 常见错误, 抖音key
CURATED = [
    # ---------------- 胸 ----------------
    ("Barbell_Bench_Press_-_Medium_Grip", "杠铃卧推", "chest", "reps", 100, 2, 4, 10, 120,
     "平躺凳上，双脚踩实地面，肩胛骨后收下沉；双手略宽于肩握杠，杠铃下放至胸部中下沿；胸肌发力推回起点，肘不完全锁死。",
     "不要耸肩、不要弹震胸口；大臂与躯干夹角保持在 45°–75°。", "bench"),
    ("Dumbbell_Bench_Press", "哑铃卧推", "chest", "reps", 96, 2, 4, 10, 90,
     "双手各持一只哑铃平躺，拳眼相对；哑铃下放至胸两侧、肘略低于躯干；胸部发力向上推起并在顶端靠拢。",
     "下放不要过深拉扯肩前侧，腰部保持自然弧度。", None),
    ("Incline_Dumbbell_Flyes", "上斜哑铃飞鸟", "chest", "reps", 90, 2, 3, 12, 75,
     "靠背调至 30°–45°，双手持哑铃在胸前上方、肘微屈；以肩为轴沿弧线向两侧打开至胸肌有拉伸感；胸肌夹回起点。",
     "肘角全程固定，不要变成推举；重量宁轻勿重。", None),
    ("Flat_Bench_Cable_Flyes", "绳索夹胸", "chest", "reps", 90, 2, 3, 12, 75,
     "站于龙门架中间，双手握把、肘微屈；身体略前倾，双臂沿弧线向身前合拢；顶峰停顿 1 秒再缓慢还原。",
     "避免用腰背借力前后晃动，保持核心收紧。", None),
    ("Dips_-_Chest_Version", "双杠臂屈伸（胸）", "chest", "reps", 90, 1, 4, 8, 90,
     "双手撑杠、身体略前倾、双腿屈膝交叉；屈肘下放至肩略低于肘；胸部和三头发力撑起至手臂伸直。",
     "肩膀不要耸起，下放深度以肩部无不适为限。", None),
    ("Pushups", "标准俯卧撑", "chest", "reps", 84, 1, 4, 12, 75,
     "双手略宽于肩撑地，头、背、臀一条直线；屈肘让胸部接近地面；胸肌和三头发力推回起点。",
     "不要塌腰、不要撅屁股；肘部朝斜后方约 45°，不要向外完全打开。", "pushup"),
    ("Incline_Push-Up", "上斜俯卧撑", "chest", "reps", 84, 1, 3, 12, 60,
     "双手撑在桌沿或凳面上，身体成一直线；屈肘让胸口靠近支撑面；推回起点。",
     "支撑越高越轻松，适合新手建立推力基础。", None),
    ("Decline_Barbell_Bench_Press", "下斜杠铃卧推", "chest", "reps", 100, 2, 4, 10, 120,
     "仰卧在下斜凳上，双脚勾住挡腿固定；杠铃下放至胸部下沿；胸肌下束发力推起。",
     "起杠和收杠时请同伴保护，下放控制不要砸胸。", None),
    ("Machine_Bench_Press", "器械推胸", "chest", "reps", 96, 2, 4, 12, 75,
     "调整座椅使握把与胸部中下沿同高；背部贴紧靠垫；向前推起至手臂接近伸直，再缓慢还原。",
     "肩部下沉贴住靠背，不要缩脖耸肩。", None),
    ("Dumbbell_Flyes", "哑铃飞鸟", "chest", "reps", 90, 2, 3, 12, 60,
     "平躺双手持哑铃，掌心相对、肘微屈；沿弧线向两侧下放至胸肌拉伸；夹胸还原。",
     "重量要轻，全程感受胸肌而不是肩膀。", None),
    # ---------------- 背 ----------------
    ("Bent_Over_Barbell_Row", "俯身杠铃划船", "back", "reps", 90, 2, 4, 10, 90,
     "屈髋俯身约 45°，膝盖微屈、背部挺直，双手正握杠铃；将杠铃拉向肚脐方向，肩胛后收；缓慢下放。",
     "腰不要弓、不要用身体起伏甩重量；大臂贴近身体。", "row"),
    ("One-Arm_Dumbbell_Row", "单臂哑铃划船", "back", "reps", 90, 2, 4, 10, 75,
     "一手一膝撑凳，背部保持平直，另一手持哑铃自然下垂；肘部贴身将哑铃拉向髋部；缓慢下放。",
     "拉起时躯干不要旋转，想象肘往后顶而不是手往上提。", None),
    ("Seated_Cable_Rows", "坐姿绳索划船", "back", "reps", 90, 2, 4, 12, 75,
     "坐姿双脚蹬住踏板，膝微屈、背挺直；双手握把拉向腹部，肩胛后收；缓慢还原。",
     "回放时不要含胸弓背，保持躯干基本固定。", None),
    ("Wide-Grip_Lat_Pulldown", "宽握高位下拉", "back", "reps", 96, 2, 4, 10, 90,
     "坐姿大腿卡在挡板下，双手宽握横杆；先沉肩，再把横杆拉向锁骨；缓慢还原至手臂伸直。",
     "不要后仰借力，不要把杆拉到颈后。", None),
    ("Close-Grip_Front_Lat_Pulldown", "窄距反手高位下拉", "back", "reps", 96, 2, 3, 10, 90,
     "坐姿，双手与肩同宽反握横杆；沉肩后拉向胸口上方；缓慢还原感受背阔肌拉伸。",
     "肘部沿身体两侧向下，不要用二头肌硬拉。", None),
    ("Pullups", "引体向上", "back", "reps", 100, 2, 4, 8, 120,
     "双手略宽于肩正握单杠，悬垂时肩胛下沉；背阔肌发力把身体拉起至下巴过杠；控制下放至手臂伸直。",
     "不要蹬腿摆动；力量不足可用弹力带辅助或做离心下放。", "pullup"),
    ("Inverted_Row", "反向划船", "back", "reps", 90, 2, 4, 10, 90,
     "把杠固定在腰部高度，仰卧钻到杠下，双手略宽于肩握杠；身体绷直，将胸口拉向杠；缓慢下放。",
     "身体越水平越难，可屈膝降低难度。", None),
    ("T-Bar_Row_with_Handle", "T杠划船", "back", "reps", 90, 2, 4, 10, 90,
     "双脚踩在踏板上，屈髋俯身、背挺直，双手握 T 杆把手；拉向腹部并夹紧肩胛；缓慢下放。",
     "起身时不要用腰部猛挺，保持核心收紧。", None),
    ("Dumbbell_Shrug", "哑铃耸肩", "back", "reps", 84, 2, 3, 15, 60,
     "双手持哑铃自然垂于体侧，站直；斜方肌发力把肩膀向耳朵方向耸起；顶峰停顿后缓慢下放。",
     "不要转动肩关节，也不要屈肘借力。", None),
    ("Face_Pull", "绳索面拉", "back", "reps", 84, 2, 3, 15, 60,
     "绳索调到面部高度，双手对握绳索、拇指朝后；把绳索拉向眉心两侧，同时肩外旋；缓慢还原。",
     "用轻重量把动作做慢，重点在后束和上背。", None),
    # ---------------- 腿 ----------------
    ("Barbell_Squat", "杠铃深蹲", "legs", "reps", 100, 2, 4, 8, 150,
     "杠铃架在上背斜方肌中部，双脚与肩同宽略外展；屈髋屈膝下蹲至大腿约与地面平行；脚掌全脚掌发力站起。",
     "膝盖顺着脚尖方向，不要内扣；腰背全程保持中立。", "squat"),
    ("Front_Barbell_Squat", "前蹲", "legs", "reps", 96, 2, 4, 8, 120,
     "杠铃架在锁骨前侧，双肘抬高、上身挺直；下蹲至大腿低于水平；股四头肌发力站起。",
     "肘部一旦下沉杠铃就会滑落，全程顶肘。", None),
    ("Goblet_Squat", "高脚杯深蹲", "legs", "reps", 90, 2, 3, 12, 75,
     "双手托住一只哑铃或壶铃置于胸前；双脚略宽于肩，下蹲至大腿与地面平行；收紧核心站起。",
     "下蹲时手肘尽量在膝盖内侧，保持胸口朝前。", None),
    ("Bodyweight_Squat", "徒手深蹲", "legs", "reps", 88, 1, 3, 15, 60,
     "双脚与肩同宽，手臂前伸保持平衡；臀部向后坐、屈膝下蹲至大腿约水平；脚掌踩实站起。",
     "膝盖与脚尖同向，脚跟不要离地。", None),
    ("Leg_Press", "腿举", "legs", "reps", 96, 2, 4, 12, 90,
     "坐姿背臀贴紧靠垫，双脚与肩同宽踩在踏板中部；屈膝下放至大腿靠近腹部；脚掌发力蹬起，膝盖微屈不锁死。",
     "下放时腰部不要离开靠垫，不要用膝盖内扣。", None),
    ("Barbell_Deadlift", "杠铃硬拉", "legs", "reps", 90, 2, 4, 6, 150,
     "双脚与髋同宽，杠铃贴近小腿；屈髋屈膝、挺胸收背握杠；腿部蹬地、髋部前推把杠拉直，杠铃贴身上行。",
     "全程背部中立不弓腰；不要用腰猛地后仰锁顶。", "deadlift"),
    ("Romanian_Deadlift", "罗马尼亚硬拉", "legs", "reps", 90, 2, 4, 10, 90,
     "双手持杠站立，膝盖微屈固定；臀部向后推、上身前倾，杠铃贴近大腿下滑至腘绳肌有拉伸感；臀部发力站直。",
     "动作是屈髋不是下蹲，小腿尽量保持垂直。", None),
    ("Sumo_Deadlift", "相扑硬拉", "legs", "reps", 90, 2, 4, 8, 120,
     "双脚宽站、脚尖外展约 45°，双手在腿内侧握杠；挺胸沉髋，双腿外展蹬地把杠铃拉起。",
     "膝盖必须顺着脚尖方向外推，不要内扣。", None),
    ("Dumbbell_Lunges", "哑铃弓步蹲", "legs", "reps", 88, 2, 3, 10, 75,
     "双手持哑铃站立；一脚向前迈出一大步，下蹲至前后膝约 90°；前脚发力回到站姿，换另一侧。",
     "上身保持直立，前膝不要超过脚尖太多。", "lunge"),
    ("Barbell_Lunge", "杠铃箭步蹲", "legs", "reps", 88, 2, 3, 8, 90,
     "杠铃架上背，站姿；单脚向前迈步下蹲至后膝接近地面；前脚蹬地还原，换腿。",
     "重心在两脚之间，躯干不左右歪斜。", None),
    ("Lying_Leg_Curls", "俯卧腿弯举", "legs", "reps", 84, 2, 3, 12, 60,
     "俯卧在器械上，脚踝勾住滚垫；腘绳肌发力屈膝把滚垫拉向臀部；缓慢还原。",
     "髋部贴紧垫子不要翘起。", None),
    ("Leg_Extensions", "坐姿腿屈伸", "legs", "reps", 84, 2, 3, 12, 60,
     "坐姿背部贴紧靠垫，脚踝顶住滚垫；股四头肌发力伸膝至腿接近伸直；顶峰停顿后缓慢下放。",
     "重量适中，膝角不要猛甩猛弹。", None),
    ("Standing_Calf_Raises", "站姿提踵", "legs", "reps", 80, 2, 4, 15, 45,
     "前脚掌踩在台阶边缘，脚跟悬空；小腿发力把脚跟提到最高；顶峰停 1 秒缓慢下放至拉伸。",
     "膝盖保持伸直，动作全幅度、慢上慢下。", None),
    ("Barbell_Hip_Thrust", "杠铃臀推", "legs", "reps", 90, 2, 4, 10, 90,
     "上背（肩胛下沿）靠凳，杠铃垫好放在髋部；双脚踩实；臀部发力把髋部顶至躯干与大腿成一直线。",
     "顶峰夹紧臀部停 1 秒，不要用腰过度反弓代偿。", "hipthrust"),
    ("Butt_Lift_Bridge", "仰卧臀桥", "legs", "reps", 84, 2, 3, 15, 45,
     "仰卧屈膝，双脚与髋同宽踩地，手臂放体侧；臀部发力抬起髋部至肩、髋、膝成一直线；顶峰夹臀再缓慢下放。",
     "用臀部发力而不是腰部拱起，膝盖对准脚尖。", None),
    ("Glute_Kickback", "跪姿后踢腿", "legs", "reps", 84, 1, 3, 15, 45,
     "四点跪姿，双手撑地；一条腿屈膝 90° 向后上方踢起，臀部发力到最高点；缓慢还原后换腿。",
     "腰部保持稳定不要塌腰。", None),
    ("Freehand_Jump_Squat", "深蹲跳", "legs", "reps", 120, 1, 3, 12, 60,
     "站姿下蹲至大腿约水平；双腿蹬地向上跳起，落地时前脚掌着地并顺势屈膝缓冲进入下一次。",
     "落地要轻，膝盖对准脚尖，感觉膝痛就改做徒手深蹲。", None),
    # ---------------- 肩 ----------------
    ("Dumbbell_Shoulder_Press", "哑铃肩推", "shoulders", "reps", 96, 2, 4, 10, 90,
     "坐姿或站姿，双手持哑铃于肩两侧、掌心向前；三角肌发力向上推起至手臂接近伸直；缓慢下放至耳侧。",
     "不要耸肩、不要塌腕；腰部不要过度反弓。", "shoulderpress"),
    ("Barbell_Shoulder_Press", "杠铃肩推", "shoulders", "reps", 96, 2, 4, 8, 120,
     "站姿或坐姿，杠铃置于锁骨前；收紧核心，垂直向上推起过头；控制下放回锁骨。",
     "推起时头部略后收让出杠铃路径，不要靠腰借力。", None),
    ("Machine_Shoulder_Military_Press", "器械肩推", "shoulders", "reps", 96, 2, 3, 10, 75,
     "调整座椅使握把与肩同高；背部贴紧靠背；向上推起至手臂接近伸直；缓慢下放。",
     "下放时肘部略低于肩即可，不必过深。", None),
    ("Cable_Shoulder_Press", "绳索肩推", "shoulders", "reps", 96, 2, 3, 10, 75,
     "面向低位滑轮站立或单膝跪姿，双手握把于肩侧；向上推起过头；缓慢还原。",
     "绳索提供持续张力，全程保持核心收紧。", None),
    ("Side_Lateral_Raise", "哑铃侧平举", "shoulders", "reps", 80, 2, 3, 15, 60,
     "双手持哑铃垂于体侧，肘微屈；三角肌中束发力将手臂向两侧抬至与肩同高；缓慢下放。",
     "不要耸肩、不要甩身体；小重量慢速做。", None),
    ("Seated_Side_Lateral_Raise", "坐姿侧平举", "shoulders", "reps", 80, 2, 3, 15, 60,
     "坐姿双手持哑铃，肘微屈；向两侧抬起至与肩同高；控制下放。",
     "坐姿能减少借力，抬到肩高即可，不必过高。", None),
    ("Reverse_Flyes", "俯身反向飞鸟", "shoulders", "reps", 84, 2, 3, 15, 60,
     "屈髋俯身，双手持轻哑铃、掌心相对；肩后束发力向两侧打开手臂；缓慢还原。",
     "不要夹肩胛借力，想象手臂向两侧远处伸展。", None),
    ("Upright_Barbell_Row", "杠铃直立划船", "shoulders", "reps", 84, 2, 3, 12, 60,
     "双手略窄于肩正握杠铃置于大腿前；肘部引导向上提拉至胸部高度；缓慢下放。",
     "握距不要过窄，肩部不适就改用绳索或换侧平举。", None),
    # ---------------- 手臂 ----------------
    ("Barbell_Curl", "杠铃弯举", "arms", "reps", 80, 2, 3, 10, 60,
     "双手与肩同宽反握杠铃自然下垂；大臂固定，二头肌发力屈肘弯举至顶峰；缓慢下放至接近伸直。",
     "身体不要前后摆动，大臂不要前移。", None),
    ("Dumbbell_Bicep_Curl", "哑铃弯举", "arms", "reps", 80, 2, 3, 12, 60,
     "双手持哑铃垂于体侧、掌心向前；大臂贴住身体，弯举哑铃至肩前；顶峰收缩后缓慢下放。",
     "肘部固定不晃动，下放时控制不要直接掉。", "curl"),
    ("Hammer_Curls", "锤式弯举", "arms", "reps", 80, 2, 3, 12, 60,
     "双手持哑铃、掌心相对（像握锤子）；保持大臂固定向上弯举；缓慢下放。",
     "重点在前臂肱桅肌，不要耸肩借力。", None),
    ("Preacher_Curl", "牧师凳弯举", "arms", "reps", 80, 2, 3, 10, 60,
     "大臂贴靠牧师凳斜板，双手持曲杆或哑铃；弯举至前臂接近垂直；控制下放至接近伸直。",
     "底部不要完全放松锁死肘关节，重量不要过大。", None),
    ("Concentration_Curls", "集中弯举", "arms", "reps", 78, 2, 3, 12, 60,
     "坐姿，一手持哑铃，大臂内侧抵住同侧大腿内侧；弯举至顶峰挤压二头肌；缓慢下放。",
     "动作放慢，专注二头肌收缩感。", None),
    ("Cable_Hammer_Curls_-_Rope_Attachment", "绳索锤式弯举", "arms", "reps", 80, 2, 3, 12, 60,
     "面对低位滑轮站立，双手对握绳索两端；大臂固定，屈肘把绳索拉向肩前；缓慢还原。",
     "全程保持绳索张力，不要后仰借力。", None),
    ("Triceps_Pushdown", "绳索下压", "arms", "reps", 84, 2, 3, 12, 60,
     "面对高位滑轮站立，双手握把、大臂贴住体侧；三头发力伸肘下压至手臂伸直；缓慢还原。",
     "大臂全程夹紧不动，只让小臂运动。", None),
    ("Lying_Triceps_Press", "仰卧杠铃臂屈伸", "arms", "reps", 84, 2, 3, 10, 75,
     "平躺双手窄握曲杆举于胸部上方；大臂固定，屈肘将杠铃下放至额头上方；三头肌发力伸肘还原。",
     "大臂不要前后摆动；肘部有不适就降低重量或换绳索。", None),
    ("Standing_Dumbbell_Triceps_Extension", "站姿哑铃颈后臂屈伸", "arms", "reps", 84, 2, 3, 12, 60,
     "双手托住一只哑铃举过头顶；颈部固定，屈肘把哑铃下放到脑后；三头肌发力伸肘举回头顶。",
     "大臂贴近耳朵固定，不要耸肩、不要弓腰。", None),
    ("Bench_Dips", "凳上反屈伸", "arms", "reps", 84, 1, 3, 12, 60,
     "双手撑在身后凳沿，双腿前伸；屈肘下放身体至大臂约与地面平行；三头肌发力撑起。",
     "肩膀下沉不要耸肩，肩前侧不适就减小幅度。", None),
    ("Close-Grip_Barbell_Bench_Press", "窄距杠铃卧推", "arms", "reps", 96, 2, 4, 10, 90,
     "平躺，双手与肩同宽窄握杠铃；下放至胸部下沿、肘部贴身体；三头和胸发力推起。",
     "握距不要过窄，肘部收紧不外展。", None),
    # ---------------- 核心 ----------------
    ("Plank", "平板支撑", "core", "time", 80, 1, 3, 45, 45,
     "双肘撑于肩正下方，双脚前脚掌踩地；收紧核心与臀部，使头、背、臀、腿成一条直线；保持自然呼吸。",
     "不要塌腰或撅屁股，宁可缩短时间也要保持标准。", "plank"),
    ("Side_Bridge", "侧平板支撑", "core", "time", 80, 1, 3, 30, 40,
     "侧卧单肘撑地，肘在肩正下方，双脚叠放；收紧核心把髋部抬离地面成一直线；保持后换侧。",
     "身体不要前后摇晃，髋部不要下沉。", None),
    ("Crunches", "卷腹", "core", "reps", 96, 1, 3, 20, 45,
     "仰卧屈膝，双脚踩地，双手轻放耳侧；呼气时腹肌发力把上背卷离地面，下背贴地；吸气缓慢还原。",
     "不要双手抱头掰脖子，动作是卷腹不是仰卧起坐。", "crunch"),
    ("Sit-Up", "仰卧起坐", "core", "reps", 90, 1, 3, 15, 45,
     "仰卧屈膝，双脚踩地，双手交叉放胸前；腹肌发力抬起上身至坐起；缓慢下放。",
     "中老年或腰部不适者优先改做卷腹。", None),
    ("Russian_Twist", "俄罗斯转体", "core", "reps", 100, 1, 3, 20, 45,
     "坐姿屈膝、上身后倾约 45°，双手合握或持重物；腹斜肌发力带动躯干左右转动；核心全程收紧。",
     "转动来自躯干而不是甩手臂，背部保持挺直。", None),
    ("Hanging_Leg_Raise", "悬垂举腿", "core", "reps", 84, 2, 3, 10, 75,
     "双手正握单杠悬垂；收紧腹部，把双腿向上抬起至髋部以上（或屈膝抬膝）；控制下放。",
     "不要前后摆荡借力；力量不足先做屈膝抬腿。", None),
    ("Flat_Bench_Lying_Leg_Raise", "仰卧举腿", "core", "reps", 84, 1, 3, 15, 45,
     "仰卧双手放在臀部两侧或抓住凳沿；并腿伸直向上抬至与地面垂直；缓慢下放但不触地。",
     "下背部始终贴紧地面，出现腰离地就减小幅度。", None),
    ("Flutter_Kicks", "仰卧交替踢腿", "core", "time", 120, 1, 3, 30, 40,
     "仰卧双腿伸直抬离地面约 30°，下背贴地；双腿交替上下小幅摆动；保持均匀呼吸。",
     "腰不要拱起，腿越低越难，可把腿抬高降低难度。", None),
    ("Dead_Bug", "死虫式", "core", "reps", 90, 1, 3, 12, 45,
     "仰卧双手向上伸直、双腿屈膝抬离地面；对侧手脚同时向远处伸展；缓慢收回换另一侧。",
     "腰部全程压紧地面，动作慢、呼吸匀。", None),
    ("Superman", "超人式", "core", "reps", 84, 1, 3, 12, 45,
     "俯卧，双臂前伸；背部竖脊肌和臀部发力，同时抬起双臂和双腿；顶峰停顿 1 秒缓慢放下。",
     "肩膀放松不要耸肩，颈部保持中立不要抬头过猛。", None),
    ("Mountain_Climbers", "登山跑", "core", "time", 140, 1, 3, 30, 40,
     "俯撑姿势，双手在肩正下方；左右膝交替快速向胸口收拢，像原地爬山；核心收紧不塌腰。",
     "臀部不要抬太高，节奏比速度更重要。", None),
    ("Cross-Body_Crunch", "交叉卷腹", "core", "reps", 96, 1, 3, 20, 40,
     "仰卧屈膝，双手放耳侧；卷起上身同时用右肘靠近左膝，还原后换另一侧；左右交替计数。",
     "旋转来自腹斜肌，不要用手把头往前拉。", None),
    ("Cable_Crunch", "绳索卷腹", "core", "reps", 80, 2, 3, 12, 60,
     "跪在龙门架前，双手拉绳索放在头两侧；腹肌发力向下卷腹，把肘拉向大腿；缓慢还原。",
     "是脊柱弯曲而不是髋部折叠，臀部保持固定。", None),
    ("Air_Bike", "空中蹬车", "core", "reps", 100, 1, 3, 20, 40,
     "仰卧，双手放耳侧，双腿抬起；对侧肘膝相碰的同时另一腿向前蹬直；左右交替。",
     "下背贴地，节奏放慢感受腹斜肌。", None),
    # ---------------- 有氧 ----------------
    ("Jumping_Jacks", "开合跳", "cardio", "time", 130, 1, 4, 45, 20,
     "站立，双脚并拢、双手放身体两侧；双脚跳开同时双手过头击掌；再跳回还原；保持节奏连续。",
     "落地轻、膝盖微屈缓冲；关节不适改做无跳跃版本（交替侧点地）。", "jacks"),
    ("Burpees", "波比跳", "cardio", "time", 120, 1, 4, 30, 30,
     "站姿下蹲双手撑地；双脚向后跳成俯撑；收腿回到蹲姿；站起并向上跳起双手过头。",
     "全程核心收紧不塌腰，累了可去掉跳跃改为走步式。", "burpee"),
    ("Rope_Jumping", "跳绳", "cardio", "time", 130, 1, 4, 60, 30,
     "双手握绳柄放体侧，前臂发力摇绳；前脚掌轻跳，每次落地膝盖微屈；保持节奏均匀。",
     "跳得低、摇得稳，不要用整条手臂大幅挥动。", None),
    ("Running_Treadmill", "跑步机慢跑", "cardio", "time", 125, 1, 1, 600, 0,
     "选择轻松配速，上身略前倾、摆臂自然；前脚掌或中脚掌着地，保持均匀呼吸。",
     "能边跑边说话的强度最合适（心率约 120–140）。", None),
    ("Rowing_Stationary", "划船机", "cardio", "time", 115, 1, 3, 180, 60,
     "脚踩绑带、屈膝前倾握柄；先蹬腿再后仰，把手拉向下胸；回程顺序相反：伸手、前倾、屈膝。",
     "发力比例大约是腿 60%、背 20%、手臂 20%。", None),
    # ---------------- 拉伸 ----------------
    ("Hamstring_Stretch", "站姿腘绳肌拉伸", "stretch", "time", 60, 1, 2, 30, 5,
     "一脚向前伸直、脚跟点地脚尖回勾，后腿微屈；屈髋上身前倾直到大腿后侧有拉伸感；保持均匀呼吸。",
     "背部保持平直，不要弓背低头去够脚尖。", None),
    ("Seated_Floor_Hamstring_Stretch", "坐姿体前屈", "stretch", "time", 60, 1, 2, 30, 5,
     "坐地双腿并拢伸直，脚尖回勾；从髋部折叠，上身向前趴向双腿；保持。",
     "拉伸感在腿后侧即可，不要强压膝盖。", None),
    ("Quad_Stretch", "站姿股四头肌拉伸", "stretch", "time", 60, 1, 2, 30, 5,
     "单手扶墙保持平衡，另一手抓住同侧脚背把脚跟拉向臀部；膝盖并拢，髋部略前顶；保持。",
     "不要弓腰、不要膝盖外翻；保持身体直立。", None),
    ("Standing_Gastrocnemius_Calf_Stretch", "推墙小腿拉伸", "stretch", "time", 60, 1, 2, 30, 5,
     "面向墙，双手推墙，一脚后撤伸直、脚跟踩实地面；身体重心前移，后腿小腿有拉伸感；保持。",
     "后脚脚尖朝正前方，脚跟不要离地。", None),
    ("Chest_And_Front_Of_Shoulder_Stretch", "胸肩前侧拉伸", "stretch", "time", 60, 1, 2, 30, 5,
     "站在门框或墙边，一侧手臂屈肘 90° 贴住门框；身体缓慢向另一侧转动，感受胸肩前侧拉伸；保持后换侧。",
     "不要耸肩，拉伸感温和即可。", None),
    ("Triceps_Stretch", "肱三头肌拉伸", "stretch", "time", 60, 1, 2, 30, 5,
     "一手臂上举屈肘，手掌放到后背；另一手轻扶肘部向头后轻拉；保持后换侧。",
     "头保持中立不要低头，不要用力猛压肘。", None),
    ("Shoulder_Stretch", "肩部后侧拉伸", "stretch", "time", 60, 1, 2, 30, 5,
     "一侧手臂伸直横过胸前；另一手托住肘部向身体方向轻拉；保持后换侧。",
     "肩膀放松下沉，不要用身体转动代替拉伸。", None),
    ("Side_Neck_Stretch", "颈部侧拉", "stretch", "time", 60, 1, 2, 20, 5,
     "坐或站直，头缓慢向一侧倾斜，让耳朵靠近肩膀；可用同侧手轻放头上加一点重量；保持后换侧。",
     "动作要慢，不要转圈或猛烈拉扯。", None),
    ("Cat_Stretch", "猫式伸展", "stretch", "time", 60, 1, 2, 30, 5,
     "四点跪姿，吸气抬头塌腰；呼气拱背低头，把脊柱向上拱起；配合呼吸缓慢来回。",
     "手臂大腿垂直地面，动作跟着呼吸走。", None),
    ("Childs_Pose", "婴儿式放松", "stretch", "time", 60, 1, 2, 40, 5,
     "跪坐，臀部坐向脚跟，双臂向前伸直趴地；额头轻触地面，感受背部与肩部舒展；深呼吸放松。",
     "膝盖不适可在小腿与大腿之间垫毛巾。", None),
    ("Seated_Glute", "坐姿臀部拉伸", "stretch", "time", 60, 1, 2, 30, 5,
     "坐姿，一侧脚踝搭在另一侧膝盖上；挺直背部向前倾，感受搭腿一侧臀部拉伸；保持后换侧。",
     "拉伸的是翘起来那条腿的臀部，背挺直再前倾。", None),
    ("Butterfly", "蝴蝶式拉伸", "stretch", "time", 60, 1, 2, 30, 5,
     "坐姿双脚脚掌相对，双手握住脚；膝盖向两侧慢慢下压，上身可略前倾；保持。",
     "不要用手猛压膝盖，让重力自然下沉。", None),
    ("Upward_Stretch", "站姿向上伸展", "stretch", "time", 60, 1, 2, 20, 5,
     "站立，双手十指交叉向上伸直，掌心朝上；踮脚或保持，身体向上延伸；深呼吸后放松。",
     "收紧核心不要塌腰，肋骨不要外翻。", None),
    ("Overhead_Stretch", "体侧拉伸", "stretch", "time", 60, 1, 2, 20, 5,
     "站立，一手叉腰，另一手上举过头向对侧侧屈；感受体侧拉伸；保持后换侧。",
     "骨盆保持稳定，不要向前后歪。", None),
]

# 开源库里没有、自建的动作（徒手/有氧补充），无图片
CUSTOM = [
    dict(id="High_Knees", name="高抬腿", nameEn="High Knees", group="cardio", mode="time", bpm=140, beatsPerRep=1,
         sets=4, target=30, rest=20, equipmentName="徒手", levelName="入门", category="有氧", muscles=["腹直肌", "股四头肌", "小腿"],
         steps="站立原地，交替快速将膝盖抬到髋部高度；双臂配合前后摆动；前脚掌着地、保持节奏。",
         tips="上身保持直立不要后仰，落地轻。", douyin="highknees"),
    dict(id="Jog_In_Place", name="原地慢跑", nameEn="Jog in Place", group="cardio", mode="time", bpm=125, beatsPerRep=1,
         sets=1, target=300, rest=0, equipmentName="徒手", levelName="入门", category="有氧", muscles=["股四头肌", "小腿"],
         steps="原地轻松慢跑，前脚掌着地，膝盖微屈；摆臂放松、呼吸均匀。",
         tips="适合热身或恢复日，能边跑边说话即可。", douyin=None),
    dict(id="Wall_Sit", name="靠墙静蹲", nameEn="Wall Sit", group="legs", mode="time", bpm=80, beatsPerRep=1,
         sets=3, target=45, rest=45, equipmentName="徒手", levelName="入门", category="力量", muscles=["股四头肌"],
         steps="背靠墙下滑至大腿与地面平行，膝盖约 90°；双脚与肩同宽踩实；保持姿势均匀呼吸。",
         tips="膝盖对准脚尖，腰背贴紧墙面。", douyin=None),
    dict(id="Bear_Crawl", name="熊爬", nameEn="Bear Crawl", group="core", mode="time", bpm=100, beatsPerRep=1,
         sets=3, target=30, rest=40, equipmentName="徒手", levelName="进阶", category="有氧", muscles=["腹直肌", "肩部", "股四头肌"],
         steps="四点跪姿，膝盖离地约 5 厘米；对侧手脚同时向前爬行；核心收紧，臀部不左右摇晃。",
         tips="背一个水杯不掉的稳定度是目标，慢比快重要。", douyin=None),
]


def load_db():
    if os.path.exists(CACHE) and os.path.getsize(CACHE) > 100000:
        return json.load(open(CACHE, encoding="utf-8"))
    req = urllib.request.Request(SRC_URL, headers={"User-Agent": "FitSelf/1.0"})
    data = json.loads(urllib.request.urlopen(req, timeout=60).read().decode("utf-8"))
    open(CACHE, "w", encoding="utf-8").write(json.dumps(data, ensure_ascii=False))
    return data


def build(extra_rows=None):
    db = {x["id"]: x for x in load_db()}
    dy = {}
    p = os.path.join(ROOT, "scripts/douyin_links.json")
    if os.path.exists(p):
        dy = json.load(open(p, encoding="utf-8")).get("items", {})

    def make(row):
        (dbid, zh, group, mode, bpm, bpr, sets, target, rest, steps, tips, dykey) = row
        src = db.get(dbid)
        if not src:
            raise SystemExit("free-exercise-db 中找不到动作: " + dbid)
        ex = dict(
            id=dbid, name=zh, nameEn=src["name"], group=group, groupName=GROUPS[group],
            muscles=[MUSCLES.get(m, m) for m in src.get("primaryMuscles", []) + src.get("secondaryMuscles", [])][:4],
            equipment=src.get("equipment", "other"), equipmentName=EQUIP.get(src.get("equipment", "other"), "其他"),
            level=src.get("level", "beginner"), levelName=LEVELS.get(src.get("level", "beginner"), "入门"),
            category={"strength": "力量", "stretching": "拉伸", "plyometrics": "爆发", "cardio": "有氧",
                      "powerlifting": "力量", "olympic weightlifting": "举重", "strongman": "大力士"}.get(src.get("category"), "力量"),
            mode=mode, bpm=bpm, beatsPerRep=bpr, sets=sets, target=target, rest=rest,
            steps=steps, tips=tips,
            images=[IMG_BASE + im for im in src.get("images", [])[:2]],
            source="free-exercise-db",
            sourceUrl="https://github.com/yuhonas/free-exercise-db/blob/main/exercises/%s.json" % dbid,
        )
        if dykey and dykey in dy:
            ex["douyin"] = {"url": dy[dykey]["url"], "title": dy[dykey]["title"]}
        return ex

    rows = CURATED + (extra_rows or [])
    out, seen = [], set()
    for row in rows:
        ex = make(row)
        if ex["id"] in seen:
            continue
        seen.add(ex["id"]); out.append(ex)
    for c in CUSTOM:
        ex = {k: v for k, v in c.items() if k != "douyin"}
        ex.update(groupName=GROUPS[c["group"]], equipment="other", level="beginner", category=c["category"],
                  images=[], source="builtin", sourceUrl="")
        if c.get("douyin") and c["douyin"] in dy:
            ex["douyin"] = {"url": dy[c["douyin"]]["url"], "title": dy[c["douyin"]]["title"]}
        if ex["id"] not in seen:
            seen.add(ex["id"]); out.append(ex)
    return out


def main():
    extra = None
    if "--extra" in sys.argv:
        spec = importlib.util.spec_from_file_location("extra", sys.argv[sys.argv.index("--extra") + 1])
        m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); extra = m.EXTRA
    data = build(extra)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(data, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    groups = {}
    for x in data:
        groups[x["groupName"]] = groups.get(x["groupName"], 0) + 1
    print("动作总数:", len(data), "| 来源:", {s: sum(1 for x in data if x["source"] == s) for s in {x["source"] for x in data}})
    print("分组:", groups, "| 带抖音链接:", sum(1 for x in data if "douyin" in x))
    print("输出:", OUT, os.path.getsize(OUT), "bytes")


if __name__ == "__main__":
    main()