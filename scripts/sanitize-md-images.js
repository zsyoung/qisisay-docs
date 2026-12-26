#!/usr/bin/env node
const fs = require("fs");
const path = require("path");

const ROOT = process.cwd();
// 确保这个路径和你本地 docs/日更 的物理路径完全一致
const TARGET_DIR = path.resolve(ROOT, "docs/日更"); 

function walkMdFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const ent of entries) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkMdFiles(p));
    else if (ent.isFile() && p.toLowerCase().endsWith(".md")) out.push(p);
  }
  return out;
}

function processContent(content, filePath) {
  const fileName = path.basename(filePath, ".md");
  // 关键：计算相对于 "docs/日更" 的路径 (例如 2026/01/0103xxx.md)
  const relative = path.relative(TARGET_DIR, filePath); 
  const parts = relative.split(path.sep);
  
  let dateStr = "";
  let cleanTitle = fileName;

  // 1. 适配你的目录结构 (parts[0]=年, parts[1]=月)
  if (parts.length >= 2) {
    const year = parts[0]; 
    // 匹配文件名开头的 MMDD (如 0103)
    const dateMatch = fileName.match(/^(\d{2})(\d{2})(.*)/);
    
    if (dateMatch) {
      dateStr = `${year}-${dateMatch[1]}-${dateMatch[2]}`;
      // 清洗标题：去掉开头的日期数字及符号
      cleanTitle = dateMatch[3].replace(/^[｜\-\s,，]+/, '').trim() || fileName;
    } else {
      // 兜底：如果文件名不含日期，用目录年份和月份，日设为 01
      const monthDir = parts[1].padStart(2, '0');
      dateStr = `${year}-${monthDir}-01`;
    }
  } else {
    // 彻底兜底：今天
    dateStr = new Date().toISOString().split('T')[0];
  }

  let body = content.trim();

  // 2. 彻底清理旧数据：移除旧 Frontmatter 和正文开头的所有一级标题
  body = body.replace(/^---[\s\S]*?---\n*/, '');
  body = body.replace(/^#\s+.+(\r?\n)*/, '');

  // 3. 重新组装：注入 date，正文加清洗后的 # 标题
  return `---\ndate: ${dateStr}\n---\n\n# ${cleanTitle}\n\n${body}`;
}

// 图片清理逻辑 (保持原有稳定性)
function isHttpUrl(u) { return /^https?:\/\//i.test(String(u || "").trim()); }
function isPlaceholderOrAnchor(u) { return !u || u.trim() === "#" || u.trim().startsWith("#"); }

// 本机路径图片（/Users /Volumes /home 等、file://、相对路径）：CI 上不存在，
// 会让 Rollup resolve 失败导致 Build VitePress 整体失败（2026-12-25 事故）
function isPublishableLocalRef(u) {
  const s = String(u || "").trim();
  return (
    /^file:\/\//i.test(s) ||
    /^\/(Users|Volumes|home|tmp|private|opt)\//i.test(s) ||
    /^\.{1,2}\//.test(s) ||
    /^~\//.test(s)
  );
}

// 返回值：{ content, violations }；violations 记录无法发布的图片引用，由 main 统一报错退出
function sanitizeImages(content, violations, filePath) {
  return content.replace(/!\[([^\]]*)\]\(\s*([^)]+?)\s*\)/g, (match, alt, rawUrl) => {
    const url = rawUrl.trim();
    if (isHttpUrl(url)) return match;
    if (isPlaceholderOrAnchor(url)) return "";
    // 本机路径与相对路径图片：不再静默删除，收集后报错（防止丢图无感知 + CI 构建失败）
    violations.push({ file: filePath, url: url, alt: alt });
    return match;
  });
}

function main() {
  const files = walkMdFiles(TARGET_DIR);
  if (files.length === 0) {
    console.log("⚠️ 路径错误：在 docs/日更 下没找到文件。请确认当前运行脚本的路径。");
    return;
  }

  let changedFiles = 0;
  const violations = [];
  for (const file of files) {
    const before = fs.readFileSync(file, "utf8");
    let after = sanitizeImages(before, violations, file);
    after = processContent(after, file);
    if (after !== before) {
      fs.writeFileSync(file, after, "utf8");
      changedFiles += 1;
    }
  }

  // 防复发（2026-12-25 事故）：存在无法发布的图片引用时立即报错退出，
  // 让当晚同步第一时间失败提醒补传 OSS，而不是等 CI 构建在远端失败
  if (violations.length > 0) {
    console.error(`❌ 发现 ${violations.length} 处无法发布的图片引用（非 http 链接，CI 构建必失败）：`);
    for (const v of violations) {
      console.error(`   ${path.relative(ROOT, v.file)}`);
      console.error(`      ![${v.alt}](${v.url})`);
    }
    console.error(`   请先上传图片到 OSS 并把链接替换为 https:// 后重跑。`);
    process.exit(1);
  }

  console.log(`✅ 成功：已为 ${changedFiles} 篇文章注入 Date 并清洗标题（图片链接全部可发布）。`);
}
main();