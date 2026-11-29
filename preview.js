const addToCart = document.querySelector('#demo-cart');
const message = document.querySelector('#cart-result');

addToCart.addEventListener('click', () => {
  if (addToCart.getAttribute('aria-disabled') === 'true') return;
  message.textContent = 'Amber Table Lamp added to the demo cart. Subtotal PKR 4,500.';
  addToCart.textContent = 'Added to demo cart';
  addToCart.setAttribute('aria-disabled', 'true');
});
