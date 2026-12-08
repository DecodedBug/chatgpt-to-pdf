// A made-up conversation in the shape of ChatGPT's conversation API.
// Used by the tests and the README screenshots. Never put real chats in this repository.
'use strict';

const turns = [];

function add(role, text, extra = {}) {
  turns.push({
    author: { role, ...(extra.name ? { name: extra.name } : {}) },
    recipient: extra.recipient || 'all',
    content: extra.content || { content_type: 'text', parts: [text] },
    metadata: extra.metadata || {},
  });
}

add('system', 'hidden instructions that must never be exported', {
  metadata: { is_visually_hidden_from_conversation: true },
});

add('user', 'Explain gradient descent with the formula, a numerical example and a little code.');

add(
  'assistant',
  String.raw`## Gradient descent

Gradient descent improves a model by taking small steps **against the gradient** of the loss.

\[
\boxed{w_{t+1} = w_t - \eta \nabla L(w_t)}
\]

where \(\eta\) is the learning rate.

### A numerical example

For \(L(w) = w^2\), starting at \(w_0 = 4\) with \(\eta = 0.1\):

| Step | Weight | Loss |
|---:|---:|---:|
| 0 | 4.00 | 16.00 |
| 1 | 3.20 | 10.24 |
| 2 | 2.56 | 6.55 |

<Chart content={{"chartType":"line","meta":{"title":"Loss after each step"},"xKey":"step","series":[{"dataKey":"loss","label":"Loss"}],"data":[{"step":"0","loss":16},{"step":"1","loss":10.24},{"step":"2","loss":6.55},{"step":"3","loss":4.19},{"step":"4","loss":2.68}]}}/>

### In Python

${'```'}python
def gradient_descent(w, learning_rate=0.1, steps=4):
    for _ in range(steps):
        w -= learning_rate * 2 * w   # dL/dw = 2w
    return w

print(round(gradient_descent(4.0), 4))
${'```'}`,
);

add('user', 'Nice. Now compare the three variants and quiz me.');

add(
  'assistant',
  String.raw`## Three variants

<grid columns={3} gap={2}>
  <grid-item>
    <box border radius="lg" padding={3}>
      **Batch**
      <text color="secondary" size="sm">All examples per update.</text>
    </box>
  </grid-item>
  <grid-item>
    <box border radius="lg" padding={3}>
      **Stochastic**
      <text color="secondary" size="sm">One example per update.</text>
    </box>
  </grid-item>
  <grid-item>
    <box border radius="lg" padding={3}>
      **Mini-batch**
      <badge color="success">Most used</badge>
    </box>
  </grid-item>
</grid>

${'```'}mermaid
flowchart LR
  A[Pick a batch] --> B[Compute gradient] --> C[Update weights] --> D{Converged?}
  D -- No --> A
  D -- Yes --> E[Done]
${'```'}

{@body const [answer,setAnswer]=DIL.useState("")}
{@body const [submitted,setSubmitted]=DIL.useState(false)}
{@body const options=["10","100","1000"]}
<box border radius="lg" padding={3} gap={2}>
  **Quick check:** 10,000 examples with a batch size of 100 give how many updates per epoch?
  <radio-group direction="col" value={answer} disabled={submitted}>
    {#each options as option,j}
      <radio value={String(j)}>{String.fromCharCode(65+j)}. {option}</radio>
    {/each}
  </radio-group>
  {#if submitted}
    <text color="success" weight="semibold">Correct: 10,000 / 100 = 100.</text>
  {/if}
</box>

**Checklist**

- [x] Update rule
- [x] Variants
- [ ] Momentum <FileCite ref_id="turn0file0"/>`,
  { metadata: { view_state: { root: { answer: '1', submitted: true } } } },
);

function conversation() {
  const mapping = {};
  turns.forEach((message, i) => {
    mapping[`node-${i}`] = { id: `node-${i}`, parent: i ? `node-${i - 1}` : null, message: { id: `message-${i}`, ...message } };
  });
  return { title: 'Gradient descent, explained', current_node: `node-${turns.length - 1}`, mapping };
}

module.exports = { conversation };
