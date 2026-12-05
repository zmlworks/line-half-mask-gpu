// Gesturefy に書く文字列を、ボタンでクリップボードにコピーする。
document.querySelectorAll("[data-copy]").forEach((b) => {
  b.onclick = () => navigator.clipboard.writeText(b.previousElementSibling.textContent).then(() => {
    b.textContent = "コピーしました";
    setTimeout(() => { b.textContent = "コピー"; }, 1200);
  });
});
