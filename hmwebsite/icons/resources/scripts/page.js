String.prototype.toCamelCase = function () {
	function _do(s, c) {
		var split = s.split(c[0]);
		for (var i = 0; i < split.length; i++) {
			if (split[i].length < 2) continue;
			split[i] = split[i].toUpperCase().substr(0, 1) + split[i].substring(1);
		}
		return split.join(c[0]);
	}
	var temp = this;
	temp = _do(temp, ' ');
	temp = _do(temp, '-');
	return temp;
}

$(document).ready(function () {
	var params = new URLSearchParams(window.location.search);
	var src = params.get('src') ?? document.body.dataset.collection;
	if (src !== 'blackfolder' && src !== 'daw') {
		document.title = 'Icon collection not found';
		$('#page-title').text('Icon collection not found');
		$('#page-description').text('Choose an icon collection from the home page.');
		$('meta[name="robots"]').attr('content', 'noindex, follow');
		$('link[rel="canonical"]').remove();
		return;
	}

	var isDaw = src === 'daw';
	var title = isDaw ? 'DAW Track Icons' : 'Black Folder Icons';
	var seoTitle = isDaw ? 'DAW Track Icons | PNG Downloads' : 'Black Folder Icons | ICO Downloads';
	var description = isDaw
		? 'Icons for instruments, recording and other studio tracks. Click an icon to download its PNG file.'
		: 'Dark folder icons for organizing applications and projects. Click an icon to download its ICO file.';
	var seoDescription = isDaw
		? 'Browse DAW track icons for instruments, recording and studio tracks. Download individual icons as PNG files.'
		: 'Browse dark folder icons for organizing applications and projects. Download individual icons as ICO files.';
	var url = isDaw ? 'https://hmon.ir/icons/daw.html' : 'https://hmon.ir/icons/index.html';
	var image = isDaw
		? 'https://hmon.ir/resources/images/thumbnail-icons-daw.png'
		: 'https://hmon.ir/resources/images/thumbnail-black%20folder.png';

	document.title = seoTitle;
	$('#page-title').text(title);
	$('#page-description').text(description);
	$('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]').attr('content', seoDescription);
	$('meta[property="og:title"], meta[name="twitter:title"]').attr('content', seoTitle);
	$('meta[property="og:url"]').attr('content', url);
	$('link[rel="canonical"]').attr('href', url);
	$('meta[property="og:image"], meta[name="twitter:image"]').attr('content', image);
	$('meta[property="og:image:alt"]').attr('content', title + ' preview');
	handler.init(src, icons[src]);
});
