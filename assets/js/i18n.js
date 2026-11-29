/* 站内中英切换 —— 一份字典，不刷新页面
 * ---------------------------------------------------------------------------
 * 为什么不是"两套 HTML"：这个站有 26 个页面，其中 19 个单册页是
 * tools/photos-data.py 从 pages/album.html 生成的。做两套就是生成器、stamp 的
 * 「每页一致」检查、相簿数据全部乘以二，而且切换语言会变成一次**整页跳转**
 * （主人要的是"立即切换"，不是重载）。
 *
 * 所以这里只做一件事：页面的源文（也就是中文）*原样*写在 HTML 里，本文件拿着
 * 一张「中文 → 英文」对照表，在解析期把文本换掉。中文访客看到的就是 HTML 本身
 * ——零成本、零闪烁；只有英文访客才走字典。
 *
 * 三个必须守住的点：
 *   ① **必须在本文件头部就定下 <html lang>**。它是纯 CSS（`html[lang="en"] …`
 *      控制巨字的 CJK 字与拉丁行谁露脸）的开关，晚一步就是首帧闪一下。
 *   ② **必须在首绘之前把文本换完** ⇒ 页面末尾那句 `siteLanguage.init()` 是
 *      解析期同步执行的（不是 defer / DOMContentLoaded）。
 *   ③ **动态渲染的区块不归本文件管**：轮播、动态流、技能条、打字机自己重建
 *      DOM，本文件去改它们只会互相打架。它们各自调 siteLanguage.translate()，
 *      并在 `site-language` 事件里重绘。OWNED 那串选择器就是这条界线。
 *
 * 改字典的规矩：键 = 页面上**逐字**的中文（含全角空格/换行），值 = 英文。
 * 键里不要带首尾空白 —— 匹配前会 trim 一次。
 */
(() => {
  "use strict";

  /* ---------------------------------------------------------------- 字典 */
  /* 中文 → 英文。源文语言是中文，所以这张表是主体。 */
  const EN = {
    "仓库": "REPO",
    "草稿": "DRAFT",
    "页面加载中": "Loading page",
    "跳到主要内容": "Skip to main content",
    "rain.meow 主页": "rain.meow home",
    "打开目录": "Open menu",
    "关闭目录": "Close menu",
    "站内目录": "Site navigation",
    "主页": "Home",
    "项目": "Projects",
    "动态": "Posts",
    "照片": "Photos",
    "关于": "About",
    "切换主题": "Switch theme",
    "时雨时猫": "rain.meow",
    "来认识本猫": "Meet the cat",
    "时雨时猫的个人编程主页，从零开始学编程的旅程记录": "The personal site of rain.meow, documenting my journey into programming from scratch.",
    "// 一个小站的日常：落雨、写码、慢慢长": "// Life on a little website: rain, code and growing up slowly",
    "关于时雨时猫，分享作品和生活的地方": "Meet rain.meow and explore the things I make and the life behind them.",
    "本猫来啦": "Hello there",
    "一只爱折腾的猫，听雨、写码、打游戏，欢迎来逛逛": "A curious cat who listens to the rain, writes code and plays games. Come on in!",
    "来认识": "Meet ",
    "本猫": "the cat",
    "我是": "I’m ",
    "在 HKUST 读大二，专业是": "I’m a second-year student at HKUST studying ",
    "数据科学": "data science",
    "。MBTI 之前测过，是 INTJ，标准的 I 人。": ". My MBTI type is INTJ. Definitely an introvert.",
    "平时喜欢打游戏和游泳，也爱在网上冲浪，研究杂七杂八的东西，自学点有意思的内容。": "I like gaming and swimming. Online, I follow my curiosity wherever it takes me and teach myself things along the way.",
    "最近在学": "Lately I’ve been learning",
    "，把自己的想法说给 AI 听，让它帮我实现出来。": ", talking through my ideas with AI and getting its help to bring them to life.",
    "半只爪子": "half a paw",
    "接着写我没写完的那几行代码": "and finish those last few lines of code",
    "会的": "My ",
    "本事": "skills",
    "工具": "Tools",
    "工具循环": "Tools carousel",
    "国产大模型，写码问答": "Chinese AI model for coding questions",
    "开源 Agent 框架": "Open-source agent framework",
    "腾讯 AI 搭子，办公全能": "Tencent’s AI assistant for everyday work",
    "主力代码编辑器": "My go-to code editor",
    "代码版本与协作": "Version control and collaboration",
    "语言": "Languages",
    "语言循环": "Programming languages carousel",
    "系统级性能语言": "High-performance systems programming",
    "数据科学与脚本主力": "My go-to for data science and scripting",
    "关系型数据库查询": "Relational database queries",
    "网页内容与结构": "Web content and structure",
    "网页视觉与布局": "Web styling and layout",
    "网页交互与逻辑": "Web interactions and logic",
    "游戏": "Gaming ",
    "窝": "den",
    "王者荣耀": "Honor of Kings",
    "国服": "China server",
    "崩坏：星穹铁道": "Honkai: Star Rail",
    "星穹铁道": "Star Rail",
    "亚服": "Asia server",
    "绝区零": "Zenless Zone Zero",
    "联系": "Contact ",
    "我": "me",
    "微信官网": "WeChat website",
    "邮箱 andyttc2463 at gmail.com": "Email andyttc2463 at gmail.com",
    "一本相簿一个地方，都是当时拍的": "One place per album, photographed as I went.",
    "相簿": "Albums",
    "照片墙": "Photo wall",
    "上一册／下一册": "Previous and next albums",
    "照片放大": "Photo viewer",
    "图片预览": "Image preview",
    "关闭预览": "Close preview",
    "上一张": "Previous photo",
    "下一张": "Next photo",
    "横屏观看": "View in landscape",
    "退出横屏观看": "Exit landscape view",
    "← 全部相簿": "← All albums",
    "← 上一册": "← Previous album",
    "下一册 →": "Next album →",
    "动态，时雨时猫的记录，雨落下的每一个瞬间": "Notes and moments from the life of rain.meow.",
    "雨落笔记": "Posts",
    "下雨、拍照、写点字，想到什么就记一笔": "Rain, photos and a few words whenever something comes to mind.",
    "动态加载失败，稍后再来看看。": "Couldn’t load the posts. Please check back later.",
    "动态索引": "Post index",
    "月份归档": "Monthly archive",
    "本猫的项目，敲过的代码和做过的东西": "Projects I’ve built and code I’ve written.",
    "猫窝工坊": "Projects",
    "敲过的代码、做出来的东西，都堆在这里": "The code I’ve written and the things I’ve built, all in one place.",
    "项目列表": "Project list",
    "项目立牌，使用左右方向键切换，回车打开项目": "Project carousel. Use the left and right arrow keys to browse and Enter to open the project.",
    "回忆都收在这里，一个地方一本相簿": "My memories in photographs, one album for each place.",
    "旧时留影": "Gallery",
    "之前的回忆，一张张都记在这里": "Memories from days gone by, one photo at a time.",
    "建设中": "Coming soon",
    "← 返回主页": "← Back home",
    "香港 九龙": "Kowloon, Hong Kong",
    "香港 港岛": "Hong Kong Island",
    "香港 新界": "New Territories, Hong Kong",
    "香港 离岛": "Outlying Islands, Hong Kong",
    "中国内地": "Mainland China",
    "早安呀，新的一天，慢慢来。": "Good morning. Take your time easing into the day.",
    "午安呀，记得好好吃饭。": "Good afternoon. Remember to take a lunch break.",
    "下午好呀，累了就歇一歇。": "Good afternoon. Take a little break if you’re tired.",
    "晚上好呀，今天也辛苦了。": "Good evening. You’ve worked hard today.",
    "夜深了，早点休息，照顾好自己。": "It’s getting late. Get some rest and take care.",
    /* 项目立牌上的说明只放得下三行（--pj-band 那条字带的高度决定的）。
       英文逐字比中文宽，所以这三条是**按行数**校过的：15.12px/0.1em 下都是三行。 */
    "学习 Git & GitHub 的第一个仓库": "First Git & GitHub repository",
    "美股筛选、动量排名与策略回测": "Screening, momentum, backtests",
    "个人网站 · 你正看着的这个站点": "My personal website",
    "一个面向美股市场的量化投资研究平台，提供股票筛选、动量排名、系统化投资组合构建及历史策略回测功能。": "A quantitative investment research platform for US stock screening, momentum ranking, systematic portfolio construction, and historical strategy backtesting.",
    "打开应用": "Live app",
    "更多": "More",
    "展开全文": "Read more",
    "收起": "Show less",
    "窗外的雨从下午一直下到天黑\n猫趴在我的键盘上不肯挪窝\n我只好挪开它": "Rain falls outside from afternoon until dark\nMy cat won’t budge from the keyboard\nSo I gently move ",
    "石硖尾・深水埗": "Shek Kip Mei & Sham Shui Po",
    "公屋、旧街、茶餐厅，一条街走到底": "Public housing, old streets and cha chaan tengs, all on one long walk.",
    "油麻地・旺角": "Yau Ma Tei & Mong Kok",
    "招牌比人多，抬头全是霓虹": "More signs than people. Look up and it’s all neon.",
    "尖沙咀・星光大道": "Tsim Sha Tsui & Avenue of Stars",
    "海边那条道，天黑以后最好看": "The waterfront promenade looks its best after dark.",
    "红磡・何文田": "Hung Hom & Ho Man Tin",
    "学校、车站，还有那栋绕不出去的弯楼": "Schools, the station and that winding building I can never find my way out of.",
    "香港理工大学": "PolyU",
    "红砖、弯楼，门口那几个大字": "Red brick, a curving building and those big letters by the entrance.",
    "启德・九龙湾": "Kai Tak & Kowloon Bay",
    "旧跑道上看日落，风挺大": "Watching the sunset from the old runway. Quite a breeze up there.",
    "中环・金钟・湾仔": "Central, Admiralty & Wan Chai",
    "玻璃幕墙的反光，抬头就有一张": "Look up and there’s a photo in the reflections on the glass.",
    "太平山顶": "Victoria Peak",
    "上去一趟，维港整个摊在脚下": "From up here, Victoria Harbour spreads out beneath your feet.",
    "炮台山・金督驰马径": "Braemar Hill & Sir Cecil’s Ride",
    "为了那场日落爬上去的": "I climbed all that way for the sunset.",
    "港岛南": "South Island",
    "龙脊走一遭，赤柱歇一脚": "A hike along Dragon’s Back and a breather in Stanley.",
    "香港科技大学": "HKUST",
    "上课路上抬头就是海": "On my way to class, I look up and there’s the sea.",
    "将军澳・清水湾": "Tseung Kwan O & Clear Water Bay",
    "桥、单车、海边，慢慢逛": "Bridges, bikes and unhurried walks by the water.",
    "大澳": "Tai O",
    "棚屋挨着水，舢舨停在门口": "Stilt houses on the water, with sampans at the door.",
    "香港迪士尼乐园": "Hong Kong Disneyland",
    "一年去一趟，还是会拍城堡": "I visit once a year and still take a picture of the castle.",
    "元朗・天水围・上水": "Yuen Long, Tin Shui Wai & Sheung Shui",
    "田、牛、湿地，香港的另一面": "Fields, cattle and wetlands. Another side of Hong Kong.",
    "大埔・沙田・荃湾": "Tai Po, Sha Tin & Tsuen Wan",
    "城门河划船，铁路边上走": "Rowing on the Shing Mun River and walking along the railway.",
    "深圳・宝安": "Shenzhen: Bao’an",
    "过了关先看楼，再说吃的": "Across the border to see the buildings first and find food later.",
    "深圳・市区": "Shenzhen: City Centre",
    "商场和夜街，逛到腿软": "Malls and late-night streets until my legs gave out.",
    "珠海・横琴": "Hengqin",
    "鲸鲨从头顶游过去": "Whale sharks gliding overhead.",
    "中华基督教会深爱堂": "CCC Shum Oi Church",
    "美山楼": "Mei Shan House",
    "大坑东": "Tai Hang Tung",
    "元洲": "Un Chau",
    "青山道": "Castle Peak Road",
    "美荷楼": "Mei Ho House",
    "成兴泰粮食": "Shing Hing Tai Provisions",
    "伟伦街": "Wai Lun Street",
    "西九龙机动部队行动基地": "Police Tactical Unit Kowloon West base",
    "宝血会上智英文书院": "Holy Trinity College",
    "中华基督教会铭贤书院": "CCC Ming Yin College",
    "南山邨": "Nam Shan Estate",
    "美如楼": "Mei Yu House",
    "白田": "Pak Tin",
    "塘尾": "Tong Mi",
    "乐年花园 Cronin Garden": "Cronin Garden",
    "深水埗电子特卖城": "Sham Shui Po electronics outlet",
    "嘉安大厦": "Ka On Building",
    "香港盲人辅导会总部大楼": "Hong Kong Society for the Blind headquarters",
    "旺角": "Mong Kok",
    "渡船角": "Ferry Point",
    "海泓道": "Hoi Wang Road",
    "西区海底隧道": "Western Harbour Crossing",
    "高桥アウトレット Takahashi Outlet": "Takahashi Outlet",
    "中国银行（香港）": "Bank of China (Hong Kong)",
    "7-11便利店": "7-Eleven",
    "海庭道": "Hoi Ting Road",
    "牛极": "Gyu Goku",
    "李小龙铜像": "Bruce Lee statue",
    "植丽素商业中心": "Plant Commercial Centre",
    "香港历史博物馆": "Hong Kong Museum of History",
    "香港乐高探索中心": "LEGOLAND Discovery Centre Hong Kong",
    "海港城": "Harbour City",
    "九龙公众码头": "Kowloon Public Pier",
    "星光大道": "Avenue of Stars",
    "梳士巴利道": "Salisbury Road",
    "海洋中心": "Ocean Centre",
    "尖沙咀": "Tsim Sha Tsui",
    "海防道临时垃圾站": "Haiphong Road temporary refuse collection point",
    "洲立影艺": "MCL Cinemas",
    "尖沙咀东": "Tsim Sha Tsui East",
    "K11 ARTUS 寓馆": "K11 ARTUS",
    "邓镜波学校": "Tang King Po School",
    "进教之佑堂区-进教之佑堂": "Mary Help of Christians Church",
    "何文田站": "Ho Man Tin Station",
    "红磡湾": "Hung Hom Bay",
    "红磡货运码头": "Hung Hom Freight Pier",
    "红磡绕道": "Hung Hom Bypass",
    "香港理工大学西九龙校园": "PolyU West Kowloon Campus",
    "香港理工大学红磡湾校园": "PolyU Hung Hom Bay Campus",
    "红乐道": "Hung Lok Road",
    "陈丽玲楼": "Chan Lai Lai Building",
    "李兆基楼": "Lee Shau Kee Building",
    "学生膳堂": "Student canteen",
    "赛马会创新楼": "Jockey Club Innovation Tower",
    "李嘉诚楼": "Li Ka Shing Tower",
    "启德共融通道": "Kai Tak promenade",
    "宏照道": "Wang Chiu Road",
    "香港启德帝盛酒店": "Dorsett Kai Tak, Hong Kong",
    "启德坊": "Kai Tak Square",
    "香港岛": "Hong Kong Island",
    "赛百味": "Subway",
    "中庭": "Atrium",
    "高升大厦": "Ko Shing Building",
    "柯布连道": "O’Brien Road",
    "中国建设银行（亚洲）": "China Construction Bank (Asia)",
    "摩理臣山道": "Morrison Hill Road",
    "民光街": "Man Kwong Street",
    "毕打街": "Pedder Street",
    "湾仔北": "Wan Chai North",
    "时光隧道": "Time tunnel",
    "荣华大厦A座": "Wing Wah Building, Block A",
    "乡港": "Heung Kong",
    "炉峰峡": "Victoria Gap",
    "山顶广场": "Peak Galleria",
    "金督驰马径": "Sir Cecil’s Ride",
    "炮台山": "Fortress Hill",
    "赤柱市政大厦": "Stanley Municipal Services Building",
    "歌连臣角道": "Cape Collinson Road",
    "龙脊越野单车径 (蓝色级)": "Dragon’s Back mountain bike trail (blue grade)",
    "龙脊": "Dragon’s Back",
    "钢线湾": "Telegraph Bay",
    "数码港道": "Cyberport Road",
    "数码港三座": "Cyberport 3",
    "火鸟": "The Red Bird",
    "大学道": "University Road",
    "香港潮州商会荟萃廊": "Hong Kong Chiu Chow Chamber of Commerce Gallery",
    "小蜜蜂幼稚园": "Little Bee Kindergarten",
    "恒生银行": "Hang Seng Bank",
    "香港赛马会大堂": "Hong Kong Jockey Club Atrium",
    "共振桥": "Resonance Bridge",
    "谭仔三哥": "TamJai SamGor",
    "至善街": "Chi Shin Street",
    "北桥": "North Bridge",
    "将军澳南": "Tseung Kwan O South",
    "康城路": "Lohas Park Road",
    "翠善街": "Chui Shin Street",
    "龙虾湾郊游径": "Lung Ha Wan Country Trail",
    "清水湾骑术学校及教育中心": "Clear Water Bay Equestrian and Education Centre",
    "龙虾湾路": "Lung Ha Wan Road",
    "大澳市中心": "Tai O town centre",
    "迪士尼": "Disneyland",
    "乐园大门道": "Park Promenade",
    "小镇广场": "Town Square",
    "大街饼店": "Main Street Bakery",
    "急救站": "First aid station",
    "宏达路": "Wang Tat Road",
    "彩园路": "Choi Yuen Road",
    "青山公路－潭尾段": "Castle Peak Road – Tam Mi",
    "点心堂": "Dim Sum Tong",
    "天水围北": "Tin Shui Wai North",
    "演替之路": "Succession Walk",
    "原野漫游径": "Wildside Walk",
    "湿地公园路": "Wetland Park Road",
    "青山公路－元朗段": "Castle Peak Road – Yuen Long",
    "攸壆路": "Yau Pok Road",
    "粉岭公路": "Fanling Highway",
    "海滨大楼二座": "Harbour View 2",
    "科技大道东": "Science Park East Avenue",
    "孖桥": "Twin Bridges",
    "汀九高架桥": "Ting Kau Viaduct",
    "大涌桥路": "Tai Chung Kiu Road",
    "九龙坑新围": "Kau Lung Hang San Wai",
    "凤塘大道": "Fengtang Avenue",
    "展丰路": "Zhanfeng Road",
    "建欣路": "Jianxin Road",
    "百川路": "Baichuan Road",
    "领航高架桥": "Linghang Viaduct",
    "A栋": "Block A",
    "深圳市民顺小学": "Minshun Primary School, Shenzhen",
    "罗沙公路": "Luosha Highway",
    "西岭社区": "Xiling Community",
    "1B栋": "Block 1B",
    "南海大道": "Nanhai Avenue",
    "烟花幻彩横琴海": "Fireworks over Hengqin Bay",
    "长隆海洋王国": "Chimelong Ocean Kingdom",
    "鲸鲨馆": "Whale Shark Aquarium",
    "开学前去了一趟南昌，bro 开着小车带我四处逛。好玩的地方基本都转了一遍，玩得挺开心～就是台风把摩天轮吹没了，没坐上。香港见～": "I visited Nanchang before term started. My buddy drove me around in his little car and we saw just about everything. Had a great time! The typhoon put the Ferris wheel out of action, so we missed that ride. See you in Hong Kong~",
    "今天从无锡出发去苏州玩了w\n逛了留园，人真多，不过穿古装的也特别多，到处都是拍写真的，特别热闹。山塘街人也少不了多少，那边景点和居民区混在一起，走两步就是小桥流水，感觉挺自在。后来实在走不动了，躲到万象城去了，吹着空调逛小店，确实比在外面晒着舒服。\n晚上回来腿都酸了，不过跑了这么多地方，还是挺好玩的～o(≧v≦)o": "Went from Wuxi to Suzhou today!\nThe Lingering Garden was packed with people posing for photos in period dress. Shantang Street was almost as busy. The sights mingle with the neighbourhood there, and a little bridge over a canal is never more than a few steps away. When my legs finally gave out, I ducked into MixC to browse the little shops. Air conditioning definitely beats baking in the sun.\nMy legs ached by the time I got back, but it was such a fun day~ o(≧v≦)o",
    "这个烤肉还挺好吃的\n(^_−)−☆": "This barbecue was really good\n(^_−)−☆",
    "是一只好可爱的小猫咪呀～(´▽｀)": "Such a cute little cat~ (´▽｀)",
    "和 bro 一起过生日\n今年的生日没有遗憾了\n(´▽｀)": "Spent my birthday with my buddy.\nEverything I wished for this year.\n(´▽｀)",
    "今天收到的小礼物，挺棒的～\no(*////▽////*)q": "A little gift I got today. Love it~\no(*////▽////*)q",
    "拿下铠的的金标，我的第二个万战英雄\no(≧v≦)o": "Got the gold badge for Kaizer, my second hero to reach 10,000 power!\no(≧v≦)o",
    "又一趟旅行结束。\n这次跟以前不太一样。\n以前总想着把行程跑完，这次没怎么按计划来。\n反而是一些顺路碰上的小事记得最清楚。\n有次随便搭了辆车，路边买了支雪糕，还突然跑去吃了顿海底捞。\n现在还能想起来的，就这几样。\n谢谢你陪我走这一趟，再见啦，挚友～": "Another trip comes to an end.\nThis one felt different.\nI used to try to tick everything off the itinerary. This time we barely followed it.\nIt’s the little things we stumbled into that I remember best.\nWe hopped on a random ride, bought ice cream by the road and suddenly decided to go for hot pot at Haidilao.\nThose are the moments that come back to me now.\nThanks for sharing this trip with me. See you again, my dear friend~",
    "云下的马路与车": "Cars on a road beneath the clouds",
    "工学院（SENG）入口": "School of Engineering entrance",
    "走在校园里的人": "People walking on campus",
    "室内一角": "A corner of a room",
    "窗外的水面与山丘": "Water and hills seen through a window",
    "夜里的楼与树": "Buildings and trees at night",
    "HKUST 立体字与横幅": "HKUST letters and a banner",
    "夜里的穹顶建筑": "A domed building at night",
    "夜里亮着灯的小路": "A lamplit path at night",
    "墙上的南昌方言词": "Nanchang dialect expressions on a wall",
    "山与湖": "Hills and a lake",
    "乐园里的摩天轮": "A Ferris wheel in the park",
    "城区街景与招牌": "City streets and shop signs",
    "夜里的街景": "A street at night",
    "街头墙绘与地铁标识": "Street art and a metro sign",
    "院子里的猫与绿植": "A cat among plants in a courtyard",
    "街角的小狗与横幅": "A dog and a banner on a street corner",
    "街边的店铺与人": "Shops and pedestrians",
    "苏州站与 ASCOTT 大楼": "Suzhou Station and the Ascott building",
    "盘里的肉与配菜": "Meat and side dishes on a plate",
    "盘里的肉与香肠": "Meat and sausages on a plate",
    "木栏上的猫": "A cat on a wooden railing",
    "趴着的猫": "A cat lying down",
    "猫的特写": "Close-up of a cat",
    "写着 love you 的生日蛋糕": "Birthday cake with “love you” icing",
    "摊在桌上的小礼物：T 恤与水壶": "A T-shirt and water bottle laid out on a table",
    "城市天际线与草坪": "City skyline beyond a lawn",
    "老街上的店招": "Shop signs on an old street",
    "江边的钟楼": "Clock tower by the river",
    "建筑壁龛里的雕像": "A statue in a wall niche",
    "树荫下的街口": "A shady street corner",
    "带旗子的老建筑立面": "Flags on the façade of an old building",
    "江对岸的城市轮廓": "City outline across the river",
    "夕阳下的高楼群": "High-rises at sunset",
    "仰视高楼": "Looking up at a skyscraper",
    "夜里的江面与楼群": "The river and skyline at night",
    "江边的人潮": "Crowds by the river",
    "夜里的街口与车流": "Night traffic at an intersection",
    "手机上的上海地图截图": "A phone screenshot of a Shanghai map",
    "地铁线路图上的大运 Universiade 站": "Universiade Station on a metro map",
    "房间里的电脑与屏幕": "A computer and monitor in a room",
    "一盘菜": "A plated dish",
    "一杯饮料和一碗饭": "A drink and a bowl of rice",
    "一碗饭和一杯饮品": "Rice with a drink",
    "街景与路边广告牌": "A street and roadside billboard",
    "「恭喜您获得本周荣耀称号」的结算页": "Game results awarding this week’s honor title",
    "金标结算：星级 +2、距离市榜前 100": "Gold badge results showing two stars gained and progress toward the city top 100",
    "瑞幸街口": "Street corner by Luckin Coffee",
    "木台上酣睡的猫": "A cat sleeping on a wooden platform",
    "一支雪糕": "An ice cream",
    "水边的雕像": "Statue by the water",
    "人挤人的老街": "A crowded old street",
    "霸王茶姬的袋子": "A Chagee bag",
    "两只长毛猫": "Two long-haired cats",
    "书架边的猫": "A cat beside a bookshelf",
    "情人节游戏活动页": "Valentine’s Day game event",
    "熊出没的零食": "Boonie Bears snacks",
    "海边的蓝色屋顶小镇": "A seaside town with blue roofs",
    "残梦若归鸿": "Canmeng Ruoguihong"
  };

  /* 英文 → 中文。只装**源文本来就是英文**的那几条（动态正文里主人自己写的
     英文句子）。界面上的英文标签（SELECTED WORKS / WELCOME TO / Menu…）是设计
     的一部分，中文模式下也照原样显示，**不要**往这张表里加。 */
  const ZH = {
    "My first day at HKUST~ (≧∇≦)": "在香港科技大学的第一天～ (≧∇≦)",
    "Spent the whole day on a group city walk! Super crowded, and so many foreigners around. SH really is a proper metropolis. The harbor view is gorgeous~ o(≧v≦)o\nPS: Yesterday was such a tiring day 囧": "跟大家在上海逛了一整天！人山人海，还遇到了好多外国游客。上海真的很有大都市的感觉，江边的风景太美啦～ o(≧v≦)o\nPS：昨天可真累呀 囧",
    "My first time in Shanghai": "第一次来上海",
    "Pretty obsessed with the lifestyle and cuisine in Shenzhen. I’ve been enjoying life these past few days~\n(≧∇≦)": "好喜欢深圳的生活节奏和美食，这几天过得真开心～\n(≧∇≦)"
  };

  /* ------------------------------------------------------------ 组合规则 */
  /* 页面上大量文本是"拼"出来的，逐句收进字典会变成几百条近似重复： */
  const SUFFIX = " — rain.meow";                    /* <title> 的后缀 */
  const COLON = { "放大": "Enlarge", "上一册": "Previous album", "下一册": "Next album" };
  const COUNT = /^(\d+)\s*张(?:照片)?$/;             /* "19 张" / "19 张照片" */

  const has = (table, key) => Object.prototype.hasOwnProperty.call(table, key);

  function toEn(text) {
    if (has(EN, text)) return EN[text];
    if (text.endsWith(SUFFIX)) { const head = toEn(text.slice(0, -SUFFIX.length)); return head + SUFFIX; }
    /* 全角空格：相簿墙的一行里"书名　一句话"、灯箱的"放大：地名　日期" */
    const cells = text.split("\u3000");
    if (cells.length > 1) return cells.map(toEn).join(" · ");
    const colon = text.indexOf("：");
    if (colon > 0) return (COLON[text.slice(0, colon)] || toEn(text.slice(0, colon))) + ": " + toEn(text.slice(colon + 1));
    const count = COUNT.exec(text);
    if (count) return count[1] + (count[1] === "1" ? " photo" : " photos");
    return text;
  }
  const toZh = (text) => (has(ZH, text) ? ZH[text] : text);

  /* ------------------------------------------------------------ 语言状态 */
  const KEY = "rainmeow-language";
  const root = document.documentElement;

  let lang;
  {
    let stored = null;
    let forced = null;
    try { stored = localStorage.getItem(KEY); } catch {}
    /* ?lang=en / ?lang=zh 优先，并就地存下来 —— 分享链接时能直接把对方带进
       对应语言，也方便量测（26 页 × 2 语言不必脚本里改 localStorage）。 */
    try { forced = new URLSearchParams(location.search).get("lang"); } catch {}
    if (forced === "en" || forced === "zh") {
      lang = forced;
      try { localStorage.setItem(KEY, forced); } catch {}
    } else {
      lang = stored === "en" ? "en" : "zh";
    }
    root.lang = lang === "en" ? "en" : "zh-CN";
  }

  /* ---------------------------------------------------------- DOM 挂载点 */
  /* 这些区块由各自的脚本整块重建（见文件头的第 ③ 条），本文件不碰。 */
  const OWNED = [
    /* 页面标题区（巨型方字 + 彩色拉丁行）**两种语言都保持原样** ——
       它是这个站的版式本身（「猫窝工坊 / PROJECTS」），不是待翻译的文案。 */
    ".about-title", ".hero-title-text", ".album-title",
    ".menu-link-text",      /* 导航文字：script.js 的滚动文字轨道 */
    ".menu-tool-label",     /* 语言/主题按钮的标签：本文件自己写，走 syncToggle */
    ".pj-stage",            /* 项目立牌：projects-carousel.js */
    ".dy-stream", ".dy-day", "#dySide", /* 动态流与侧栏：posts.html 内联脚本 */
    ".skills-chip-desc",    /* 技能条说明：about-loop.js（悬停换行） */
    "#typewriter-text"      /* 建设中页的打字机 */
  ].join(",");

  /* 属性（alt / aria-label / title）另算一套：动态流里的**文字**归 posts.html 管，
     但 #dySide / .dy-day 自己那几条 aria-label 是写死在 HTML 里的，得跟着翻。 */
  const OWNED_ATTR = [
    ".about-title", ".hero-title-text", ".album-title",
    ".menu-tool-label", ".pj-stage", "#typewriter-text"
  ].join(",");

  const jobs = [];
  let ready = false;

  function bindText(node) {
    const raw = node.data;
    const parts = /^(\s*)([\s\S]*?)(\s*)$/.exec(raw);
    if (!parts) return;
    const [, lead, body, tail] = parts;
    if (!body) return;
    const en = toEn(body);
    if (en === body) return;                 /* 没得翻就别占一个闭包 */
    jobs.push(() => { node.data = lead + (lang === "en" ? en : body) + tail; });
  }

  function bindAttr(el, attr) {
    const raw = el.getAttribute(attr);
    if (!raw) return;
    const en = toEn(raw);
    if (en === raw) return;
    jobs.push(() => el.setAttribute(attr, lang === "en" ? en : raw));
  }

  /* 语言按钮的标签：按钮上写的是**目标语言**（中文时写 ENGLISH，英文时写中文）。
     走 .menu-roll-line 是为了不拆掉 script.js 造的滚动轨道（悬停时整行上移一格）。 */
  function syncToggle() {
    const label = document.querySelector("#languageToggle .menu-tool-label");
    if (!label) return;
    const text = lang === "en" ? "中文" : "ENGLISH";
    const lines = label.querySelectorAll(".menu-roll-line");
    if (lines.length) { for (const line of lines) line.textContent = text; }
    else label.textContent = text;
  }

  function paint() {
    for (const job of jobs) job();
    syncToggle();
  }

  /* ------------------------------------------------------------- 对外接口 */
  const translate = (text) => (lang === "en" ? toEn(text) : toZh(text));

  function select(next) {
    if (next !== "en" && next !== "zh") return;
    if (next === lang && ready) return;
    lang = next;
    try { localStorage.setItem(KEY, next); } catch {}
    root.lang = next === "en" ? "en" : "zh-CN";
    paint();
    document.dispatchEvent(new CustomEvent("site-language"));
  }

  function init() {
    if (ready) return;
    ready = true;

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.data.trim()) continue;
      if (node.parentElement && node.parentElement.closest(`script,style,noscript,template,${OWNED}`)) continue;
      bindText(node);
    }

    for (const el of document.querySelectorAll("[alt],[aria-label],[title]")) {
      if (el.closest(OWNED_ATTR)) continue;
      for (const attr of ["alt", "aria-label", "title"]) {
        if (el.hasAttribute(attr)) bindAttr(el, attr);
      }
    }
    for (const meta of document.querySelectorAll('meta[name="description"]')) bindAttr(meta, "content");

    const toggle = document.getElementById("languageToggle");
    if (toggle) toggle.addEventListener("click", () => select(lang === "en" ? "zh" : "en"));

    paint();
    document.dispatchEvent(new CustomEvent("site-language"));
  }

  /* 后退/前进缓存：整棵树原样恢复，但语言可能在别的标签页里改过。 */
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted || !ready) return;
    let stored = null;
    try { stored = localStorage.getItem(KEY); } catch {}
    const next = stored === "en" ? "en" : "zh";
    if (next !== lang) { lang = next; root.lang = next === "en" ? "en" : "zh-CN"; paint(); }
  });

  window.siteLanguage = {
    get lang() { return lang; },
    translate,
    init,
    select,
    /* 两句"带数字/带名字"的界面文案，避免调用方各自拼字符串 */
    photoIndex: (n) => (lang === "en" ? "Photo " : "第 ") + n + (lang === "en" ? "" : " 张"),
    enlarge: (name) => (lang === "en" ? "Enlarge: " : "放大：") + (name || "")
  };
})();
