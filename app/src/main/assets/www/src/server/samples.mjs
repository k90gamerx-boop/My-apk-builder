export const SAMPLE_TEMPLATES = {
  html5: {
    name: 'HTML5 Notes App',
    files: {
      'index.html': `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Quick Notes</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="shell">
    <header class="hero">
      <h1>Quick Notes</h1>
      <p>HTML5 + CSS3 + JS Offline-Ready App</p>
    </header>
    <form id="noteForm" class="row">
      <input id="noteInput" type="text" placeholder="Write a note..." required />
      <button type="submit">Add</button>
    </form>
    <ul id="noteList" class="list"></ul>
  </main>
  <script src="app.js"></script>
</body>
</html>`,
      'styles.css': `* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: system-ui, -apple-system, sans-serif;
  background: linear-gradient(160deg, #0f172a, #1e293b);
  color: #f8fafc;
  min-height: 100vh;
}
.shell { max-width: 480px; margin: 0 auto; padding: 20px; }
.hero h1 { margin: 0 0 4px; font-size: 1.6rem; }
.hero p { margin: 0 0 18px; color: #94a3b8; font-size: 0.9rem; }
.row { display: flex; gap: 8px; margin-bottom: 16px; }
input {
  flex: 1; padding: 11px 14px; border-radius: 10px;
  border: 1px solid #334155; background: #0f172a; color: #fff;
}
button {
  padding: 11px 18px; border-radius: 10px; border: 0;
  background: #38bdf8; color: #082f49; font-weight: 700; cursor: pointer;
}
.list { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }
.list li {
  background: rgba(30, 41, 59, 0.9); border: 1px solid #334155;
  padding: 12px 14px; border-radius: 10px; display: flex; justify-content: space-between; align-items: center;
}
.del { background: #ef4444; color: #fff; padding: 5px 10px; font-size: 0.78rem; }`,
      'app.js': `const form = document.getElementById('noteForm');
const input = document.getElementById('noteInput');
const list = document.getElementById('noteList');
let notes = JSON.parse(localStorage.getItem('quick_notes_v1') || '["Welcome to Web2APK!","Works 100% offline inside APK"]');

function render() {
  localStorage.setItem('quick_notes_v1', JSON.stringify(notes));
  list.innerHTML = '';
  notes.forEach((text, index) => {
    const li = document.createElement('li');
    const span = document.createElement('span');
    span.textContent = text;
    const btn = document.createElement('button');
    btn.className = 'del';
    btn.textContent = 'Delete';
    btn.onclick = () => { notes.splice(index, 1); render(); };
    li.append(span, btn);
    list.appendChild(li);
  });
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const val = input.value.trim();
  if (!val) return;
  notes.unshift(val);
  input.value = '';
  render();
});

render();`,
    },
  },
  tsx: {
    name: 'React TSX Expense Tracker',
    files: {
      'App.tsx': `import React, { useState } from 'react';
import './app.css';

interface Expense {
  id: number;
  title: string;
  amount: number;
}

export default function App() {
  const [items, setItems] = useState<Expense[]>([
    { id: 1, title: 'Coffee', amount: 120 },
    { id: 2, title: 'Metro Pass', amount: 250 },
  ]);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');

  const total = items.reduce((acc, item) => acc + item.amount, 0);

  const addExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!title.trim() || !num) return;
    setItems([{ id: Date.now(), title: title.trim(), amount: num }, ...items]);
    setTitle('');
    setAmount('');
  };

  return (
    <div className="wrap">
      <div className="card">
        <h2>TSX Expense Tracker</h2>
        <p className="total">Total Spent: ₹{total}</p>
        <form onSubmit={addExpense} className="form">
          <input
            name="title"
            placeholder="Item name"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <input
            name="amount"
            type="number"
            placeholder="₹"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <button type="submit">Add</button>
        </form>
        <div className="items">
          {items.map((item) => (
            <div key={item.id} className="item">
              <span>{item.title}</span>
              <strong>₹{item.amount}</strong>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}`,
      'app.css': `body {
  margin: 0;
  font-family: system-ui, -apple-system, sans-serif;
  background: #090d16;
  color: #f1f5f9;
}
.wrap { padding: 18px; max-width: 480px; margin: 0 auto; }
.card {
  background: #131c2e;
  border: 1px solid #26334d;
  border-radius: 16px;
  padding: 18px;
}
.total {
  font-size: 1.25rem;
  font-weight: 700;
  color: #34d399;
  margin: 6px 0 16px;
}
.form { display: grid; grid-template-columns: 1fr 90px auto; gap: 8px; margin-bottom: 16px; }
input {
  background: #0b1220;
  border: 1px solid #334155;
  color: #fff;
  padding: 10px;
  border-radius: 10px;
}
button {
  background: #6366f1;
  color: #fff;
  border: 0;
  padding: 10px 14px;
  border-radius: 10px;
  font-weight: 600;
}
.items { display: grid; gap: 8px; }
.item {
  display: flex;
  justify-content: space-between;
  background: #0f172a;
  padding: 10px 12px;
  border-radius: 10px;
}`,
    },
  },
  php: {
    name: 'PHP Dynamic Greeter',
    files: {
      'index.php': `<?php
$name = $_GET['name'] ?? 'Developer';
$features = ['Auto PHP Detection', 'Live Preview Server', 'Online/Offline APK Mode'];
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PHP Web App</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="box">
    <h1>Hello, <?= htmlspecialchars($name) ?>!</h1>
    <p class="meta">Server time: <?= date('Y-m-d H:i:s') ?></p>
    <form method="GET">
      <input type="text" name="name" placeholder="Enter your name" value="<?= htmlspecialchars($name) ?>" />
      <button type="submit">Update</button>
    </form>
    <ul>
      <?php foreach ($features as $item) { ?>
        <li><?= htmlspecialchars($item) ?></li>
      <?php } ?>
    </ul>
  </div>
</body>
</html>`,
      'style.css': `body {
  margin: 0; font-family: system-ui, sans-serif; background: #18181b; color: #fafafa; padding: 20px;
}
.box {
  max-width: 460px; margin: 0 auto; background: #27272a; border: 1px solid #3f3f46; border-radius: 16px; padding: 20px;
}
.meta { color: #a1a1aa; font-size: 0.85rem; }
form { display: flex; gap: 8px; margin: 14px 0; }
input { flex: 1; padding: 10px; border-radius: 10px; border: 1px solid #52525b; background: #18181b; color: #fff; }
button { padding: 10px 16px; border-radius: 10px; border: 0; background: #a855f7; color: #fff; font-weight: 700; }
ul { padding-left: 18px; display: grid; gap: 6px; color: #e4e4e7; }`,
    },
  },
};
