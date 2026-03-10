// Smooth scroll for anchor links
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
        e.preventDefault();
        const target = document.querySelector(this.getAttribute('href'));
        if (target) {
            target.scrollIntoView({
                behavior: 'smooth',
                block: 'start'
            });
        }
    });
});

// Tab switching for code examples
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', function () {
        const provider = this.dataset.provider;
        const tabGroup = this.closest('.code-tabs');
        
        // Update active tab
        tabGroup.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        this.classList.add('active');
        
        // Show corresponding code block
        const codeBlocks = this.closest('section').querySelectorAll('.code-block');
        codeBlocks.forEach(block => {
            if (block.dataset.provider === provider) {
                block.style.display = 'block';
            } else {
                block.style.display = 'none';
            }
        });
    });
});

// Copy button functionality
document.querySelectorAll('.copy-btn').forEach(btn => {
    btn.addEventListener('click', async function () {
        const codeBlock = this.closest('.code-block');
        const code = codeBlock.querySelector('code').textContent;
        
        try {
            await navigator.clipboard.writeText(code);
            const originalText = this.textContent;
            this.textContent = 'Copied!';
            this.classList.add('copied');
            
            setTimeout(() => {
                this.textContent = originalText;
                this.classList.remove('copied');
            }, 2000);
        } catch (err) {
            console.error('Failed to copy:', err);
            this.textContent = 'Failed!';
            setTimeout(() => {
                this.textContent = 'Copy';
            }, 2000);
        }
    });
});

// Initialize: show first tab content on page load
document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('.code-tabs').forEach(tabGroup => {
        const firstBtn = tabGroup.querySelector('.tab-btn');
        if (firstBtn) {
            firstBtn.click();
        }
    });
});
