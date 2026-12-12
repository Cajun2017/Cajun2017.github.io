// Fetch 什么值得买 精选好价 and write deals/deals.json for the static
// GitHub Pages site (cajun2017.github.io/deals/). The page already reads
// deals.json from its own directory and falls back to the built-in snapshot
// when the file is missing. Parser adapted from the fullstack version's
// server/src/actions.ts, which used the same source page.
// Guard: fewer than 5 parsed deals = keep the previous deals.json untouched.
import { writeFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";

const SOURCE_URL = "https://www.smzdm.com/jingxuan/";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

// Static page categories: 数码 家电 食品 日百 服饰 运动 母婴 个护
const CATEGORY_KEYWORDS = [
  ["食品", ["坚果", "零食", "饼干", "巧克力", "咖啡", "茶叶", "牛奶", "酸奶", "大米", "食用油", "薯片", "方便面", "水果", "牛肉", "海鲜", "蛋糕", "面包", "饮料", "可乐", "啤酒", "白酒", "蜂蜜", "燕麦", "糖果", "鸡蛋", "酱油", "水饺", "馄饨", "面条", "火腿", "香肠", "生鲜", "速食", "食品", "蓝莓", "橙", "蟹", "榴莲", "黄油", "米酒"]],
  ["家电", ["电视", "冰箱", "洗衣机", "空调", "电饭煲", "空气炸锅", "扫地", "吸尘", "净水", "热水器", "微波炉", "烤箱", "吹风机", "投影"]],
  ["数码", ["手机", "耳机", "电脑", "笔记本", "平板", "显示器", "键盘", "鼠标", "充电", "数据线", "路由器", "相机", "手表", "手环", "音箱", "剃须", "显卡", "固态", "内存", "主板", "switch", "iphone", "ipad", "macbook"]],
  ["个护", ["面膜", "口红", "精华", "防晒", "洗发", "护发", "沐浴", "牙膏", "香水", "粉底", "眼影", "卸妆", "洁面", "护肤", "面霜", "乳液", "身体乳", "卫生巾", "洗手液", "染发", "美妆", "唇膏", "电动牙刷"]],
  ["母婴", ["奶粉", "纸尿裤", "婴儿", "宝宝", "儿童", "玩具", "积木", "奶瓶", "童装", "绘本", "乐高", "推车"]],
  ["运动", ["跑鞋", "运动", "健身", "瑜伽", "帐篷", "户外", "登山", "骑行", "篮球", "足球", "羽毛球", "哑铃", "泳衣", "冲锋衣"]],
  ["服饰", ["大衣", "羽绒服", "卫衣", "T恤", "衬衫", "长裤", "短裤", "牛仔裤", "连衣裙", "半裙", "运动鞋", "皮鞋", "凉鞋", "拖鞋", "双肩包", "手提包", "斜挎包", "钱包", "帽子", "围巾", "内衣", "袜子", "外套", "夹克", "毛衣", "保暖", "睡衣"]],
];

function classify(title) {
  const lower = title.toLowerCase();
  for (const [cat, keywords] of CATEGORY_KEYWORDS) {
    if (keywords.some((k) => lower.includes(k.toLowerCase()))) return cat;
  }
  return "日百";
}

function stripTags(fragment) {
  return fragment
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ").trim();
}

function firstMatch(text, pattern) {
  return pattern.exec(text)?.[1] ?? "";
}

export function parseDeals(html) {
  const cards = html.split("jingxuan-horizontal-list__item").slice(1);
  const deals = [];
  const seen = new Set();
  for (const card of cards) {
    const link = /feed-horizontal-card__title-link" href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(card);
    if (!link) continue;
    const url = link[1];
    const title = stripTags(link[2]);
    const id = /\/p\/(\d+)\//.exec(url)?.[1];
    if (!title || !id || seen.has(id)) continue;
    seen.add(id);
    const price = Number.parseFloat(
      firstMatch(card, /feed-deal-price__integer[^>]*>([^<]*)</) +
      firstMatch(card, /feed-deal-price__decimal[^>]*>([^<]*)</));
    if (!Number.isFinite(price)) continue;
    const originalText = stripTags(firstMatch(card, /feed-deal-price__original[^>]*>([\s\S]*?)<\/s>/));
    const original = Number.parseFloat(/([\d.]+)/.exec(originalText.replace("原价", ""))?.[1] ?? "");
    const tags = [...card.matchAll(/feed-horizontal-tag__text[^>]*>([^<]+)</g)]
      .map((m) => m[1].trim()).filter((t) => t && t !== "精选");
    const summary = stripTags(firstMatch(card, /feed-horizontal-card__summary[^>]*>([\s\S]*?)<\/p>/))
      .replace(/^…\s*阅读全文\s*/, "").slice(0, 80);
    deals.push({
      title,
      price,
      was: Number.isFinite(original) && original > price ? original : null,
      cat: classify(title),
      mall: firstMatch(card, /feed-horizontal-deal-card__mall"[^>]*>([^<]+)</).trim(),
      note: [firstMatch(card, /feed-deal-price__info[^>]*>([^<]*)</).trim(), ...tags, summary]
        .filter(Boolean).join(" · ").slice(0, 90) || "下单前核对商城价格",
      url,
      hot: Math.max(50, 100 - deals.length),
      time: "今天",
    });
    if (deals.length >= 30) break;
  }
  return deals;
}

async function main() {
  const res = await fetch(SOURCE_URL, {
    headers: { "user-agent": UA, "accept-language": "zh-CN,zh;q=0.9" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`smzdm returned ${res.status}`);
  const deals = parseDeals(await res.text());
  if (deals.length < 5) {
    console.log(`Only ${deals.length} deals parsed; keeping previous deals.json.`);
    return;
  }
  const updated = new Date().toLocaleString("zh-CN", {
    timeZone: "Asia/Shanghai", hour12: false,
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
  mkdirSync("deals", { recursive: true });
  writeFileSync("deals/deals.json", JSON.stringify({ updated, items: deals }, null, 1) + "\n");
  console.log(`Wrote ${deals.length} deals, updated ${updated} (Asia/Shanghai).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
