// Fixed content: conversation categories, the profile form, tips, and difficulty levels.
export interface ProfileItem { k: string; label: string; ph: string; en: string; max?: number }
/* ---------- fixed content ---------- */
export const CATEGORIES = [
  { id: "trip", name: "海外旅行", desc: "空港・ホテル・お店・道", en: "travel abroad (airport, hotel, restaurant, shop, asking the way, sightseeing)" },
  { id: "work", name: "仕事", desc: "同僚や取引先と", en: "work (talking with a coworker, client or visitor, in a way that fits the learner's job)" },
  { id: "friend", name: "友人・趣味", desc: "雑談や好きなことの話", en: "casual chat with a friend or someone who shares the learner's hobby" },
  { id: "any", name: "おまかせ", desc: "AIが場面をえらぶ", en: "any everyday situation: travel, work or casual chat, your choice" },
];
export const HELPERS = ["Sorry?", "Could you say that again?", "Could you speak slowly, please?", "What does that mean?", "Just a moment, please."];
export const CAT_TIPS: Record<string, string> = {
  "言えなかった": "英語が出ずに日本語になった表現です。「言い直し」で声に出して、自分の言葉にしていきましょう。",
  "語順": "英語は「だれが → どうする → なにを」の順。まず主語と動詞を先に言うくせをつけましょう。",
  "時制": "過去の話は動詞を過去形に。went / had / was など、よく使うものから慣れていきましょう。",
  "動詞の形": "he / she のときの s や、be動詞（am / is / are）のぬけに気をつけましょう。",
  "冠詞・複数形": "a / the や複数の s です。ぬけても通じるので、気にしすぎず少しずつで大丈夫。",
  "前置詞": "in / on / at / to は単独で覚えず、at the station のようにかたまりで覚えるのが近道です。",
  "単語えらび": "似た意味の単語のとりちがえです。正しい文を丸ごとまねして覚えましょう。",
  "不自然な言い方": "通じるけれど、もっと自然な言い方がある表現です。お手本を聞いてまねしましょう。",
  "発音": "マイクに別の単語として聞き取られました。お手本を聞いて、ゆっくりはっきり言ってみましょう。",
};
// Everything here is optional. `en` is how the field is described to the AI.
export const PROFILE: { sec: string; items: ProfileItem[] }[] = [
  { sec: "基本", items: [
    { k: "name", label: "呼ばれたい名前", ph: "例：Ken", en: "wants to be called" },
    { k: "age", label: "年齢・年代", ph: "例：40代", en: "age" },
    { k: "gender", label: "性別", ph: "", en: "gender" },
    { k: "from", label: "出身（自己紹介で「I'm from ～」と言う場所）", ph: "例：東京（育った場所・自分の地元だと思う場所）", en: "says \"I'm from ...\" about (the place they identify with)" },
    { k: "born", label: "生まれた場所（出身と違う場合）", ph: "例：横浜（3歳まで）", en: "was born in (not necessarily what they call home)" },
  ] },
  { sec: "家族・くらし", items: [
    { k: "family", label: "家族構成", ph: "例：妻、小学生の娘が2人", en: "family" },
    { k: "pets", label: "ペット", ph: "例：柴犬のモモ", en: "pets" },
    { k: "home", label: "いま住んでいる場所", ph: "例：横浜", en: "lives in" },
    { k: "lived", label: "住んだことがある場所", ph: "例：4〜7歳はニューヨーク、その後ずっと東京、ここ3年は札幌", en: "has lived in" },
  ] },
  { sec: "仕事", items: [
    { k: "company", label: "会社・業種", ph: "例：SaaSのスタートアップ、社員50人", en: "company / industry" },
    { k: "role", label: "役職", ph: "例：CTO", en: "job title" },
    { k: "job", label: "仕事の内容", ph: "例：開発チームのマネジメント、採用、技術選定", en: "what they do at work" },
    { k: "workEnglish", label: "仕事で英語を使う相手・場面", ph: "例：海外のベンダーとの打ち合わせ、カンファレンス", en: "where they need English at work" },
  ] },
  { sec: "好きなこと", items: [
    { k: "hobby", label: "趣味", ph: "例：登山、料理", en: "hobbies" },
    { k: "likes", label: "好きなもの（食べ物・音楽・スポーツ・作品など）", ph: "例：ラーメン、F1、SF小説", en: "likes" },
    { k: "weekend", label: "休日の過ごし方", ph: "例：子どもと公園、ジム", en: "typical weekend" },
  ] },
  { sec: "旅行・これから", items: [
    { k: "been", label: "行ったことがある国・場所", ph: "例：台湾、ハワイ", en: "has travelled to" },
    { k: "trip", label: "行きたい国・場所", ph: "例：ロンドン、北欧", en: "wants to visit" },
    { k: "goal", label: "英語でできるようになりたいこと", ph: "例：来年の海外カンファレンスで雑談と自己紹介", en: "English goal" },
  ] },
  { sec: "そのほか", items: [
    { k: "memo", label: "自由メモ", ph: "何でも。話したい相手、苦手な場面など", en: "note from the learner", max: 400 },
  ] },
];
export const PROFILE_ITEMS: ProfileItem[] = PROFILE.flatMap((s) => s.items);

export const LEVELS: Record<number, { name: string; en: string }> = {
  1: { name: "ごくやさしい", en: "reply_en is ONE very short sentence, at most 8 words, with the most basic words only. Ask only yes/no or either-or questions, so the learner can answer in one to three words." },
  2: { name: "やさしい", en: "reply_en is 1 or 2 very short sentences, at most 14 words in total, using only very common words. End with one easy question that can be answered in a few words." },
  3: { name: "ふつう", en: "reply_en is 1 or 2 short sentences, at most 20 words in total, in plain everyday words. End with a simple what/where/when/who question that needs a full-sentence answer." },
  4: { name: "すこし長め", en: "reply_en is 2 or 3 sentences, at most 30 words in total, at a natural but clear pace. Ask follow-up questions that need a reason or a short explanation (why, how)." },
  5: { name: "自然な会話", en: "reply_en is natural conversational English of 2 or 3 sentences, with open questions and the occasional common idiom, still clearly worded." },
};
export const START_LINE = "(Start the scene now with your first line.)";

/** The fixed-task check: the same prompts every time, so results can be compared across months. `en` is read aloud. */
export const CHECK_TASKS = [
  { id: "intro", ja: "自己紹介をしてください。", en: "Please introduce yourself." },
  { id: "work", ja: "仕事について話してください。", en: "What do you do? Tell me about your work." },
  { id: "home", ja: "質問に答えてください。", en: "Where do you live, and how long have you lived there?" },
  { id: "free", ja: "質問に答えてください。", en: "What do you like to do in your free time?" },
  { id: "cafe", ja: "場面：あなたはカフェにいます。飲みものを1つ注文して、値段をきいてください。", en: "Hi there. What can I get for you?" },
  { id: "past", ja: "昨日したことを話してください。", en: "What did you do yesterday?" },
] as const;
export const CHECK_INTERVALS = [{ days: 0, label: "案内しない" }, { days: 14, label: "2週間ごと" }, { days: 30, label: "1か月ごと" }, { days: 60, label: "2か月ごと" }] as const;

/** Where a story fits. The AI picks from these; conversations use them to choose which story to draw out. */
export const EPISODE_TAGS = ["自己紹介", "仕事", "雑談", "旅行", "趣味", "家族・くらし"] as const;
/** Tags that suit each kind of free conversation (an empty list: any tag). */
export const TAGS_FOR_CATEGORY: Record<string, readonly string[]> = {
  trip: ["旅行", "雑談"], work: ["仕事", "自己紹介"], friend: ["雑談", "趣味", "家族・くらし", "旅行"], any: [],
};
