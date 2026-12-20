// Add data-lightbox-gallery to a container and data-lightbox to its image links.
// An optional data-description on each link supplies the popup caption.
(function () {
	'use strict';

	if (typeof HTMLDialogElement === 'undefined' || !HTMLDialogElement.prototype.showModal) return;

	var dialog = document.createElement('dialog');
	dialog.className = 'lightbox';
	dialog.setAttribute('aria-label', 'Image viewer');
	dialog.innerHTML =
		'<div class="lightbox-content">' +
			'<button type="button" class="lightbox-close" aria-label="Close image viewer" autofocus>Close</button>' +
			'<figure>' +
				'<img class="lightbox-image" alt="">' +
				'<figcaption class="lightbox-caption" aria-live="polite"></figcaption>' +
			'</figure>' +
			'<div class="lightbox-navigation">' +
				'<button type="button" class="lightbox-previous">Previous</button>' +
				'<span class="lightbox-counter" aria-live="polite"></span>' +
				'<button type="button" class="lightbox-next">Next</button>' +
			'</div>' +
		'</div>';
	document.body.appendChild(dialog);

	var image = dialog.querySelector('.lightbox-image');
	var caption = dialog.querySelector('.lightbox-caption');
	var counter = dialog.querySelector('.lightbox-counter');
	var navigation = dialog.querySelector('.lightbox-navigation');
	var links = [];
	var index = 0;

	function showImage() {
		var link = links[index];
		var thumbnail = link.querySelector('img');
		image.src = link.href;
		image.alt = thumbnail ? thumbnail.alt : '';
		caption.textContent = link.getAttribute('data-description') || image.alt;
		counter.textContent = (index + 1) + ' / ' + links.length;
		navigation.hidden = links.length < 2;
	}

	function move(step) {
		index = (index + step + links.length) % links.length;
		showImage();
	}

	document.addEventListener('click', function (event) {
		if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
		var link = event.target.closest('a[data-lightbox]');
		var gallery = link && link.closest('[data-lightbox-gallery]');
		if (!gallery) return;

		links = Array.from(gallery.querySelectorAll('a[data-lightbox]')).filter(function (item) {
			return !item.hidden && item.closest('[data-lightbox-gallery]') === gallery;
		});
		index = links.indexOf(link);
		if (index < 0) return;

		event.preventDefault();
		showImage();
		dialog.showModal();
	});

	dialog.querySelector('.lightbox-close').addEventListener('click', function () { dialog.close(); });
	dialog.querySelector('.lightbox-previous').addEventListener('click', function () { move(-1); });
	dialog.querySelector('.lightbox-next').addEventListener('click', function () { move(1); });
	dialog.addEventListener('click', function (event) {
		if (event.target === dialog) dialog.close();
	});
	dialog.addEventListener('keydown', function (event) {
		if (links.length < 2) return;
		if (event.key === 'ArrowLeft') {
			event.preventDefault();
			move(-1);
		} else if (event.key === 'ArrowRight') {
			event.preventDefault();
			move(1);
		}
	});
})();
