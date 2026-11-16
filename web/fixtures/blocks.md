# Quarterly note

Sales rose in March.

```chart bar id=sales title="Sales by month"
month,sales,returns
Jan,120,8
Feb,135,11
Mar,190,9
```

The rate below refreshes by itself, with or without the agent.

```live
url: http://127.0.0.1:4311/cors
every: 10
pick: price
show: "Price: {value} USD"
```

A small calculator the agent wrote, reading the sales block:

```html live use=sales
<label>Growth % <input id="g" type="number" value="10"></label>
<p id="out"></p>
<script>
  const last = Number(data.trim().split("\n").pop().split(",")[1]);
  const show = () => (out.textContent = `April forecast: ${Math.round(last * (1 + g.value / 100))}`);
  g.oninput = show;
  show();
</script>
```

https://www.youtube.com/watch?v=dQw4w9WgXcQ

Closing paragraph.
