/** Đổi công thức (MathML do KaTeX sinh kèm) sang Equation của Word (OMML), bấm vào là sửa được. */

interface MathNode { name: string; attributes: Record<string, string>; children: MathNode[]; text: string }
export interface MathLook { /** Cỡ chữ, pt. */ size: number; bold?: boolean; color?: string }

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const decode = (text: string) => text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, code: string) => code[0] !== '#' ? ENTITIES[code] ?? all
    : String.fromCodePoint(/^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1))));
const escape = (text: string) => text.replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);

/** MathML của KaTeX luôn đóng thẻ đầy đủ nên chỉ cần một bộ đọc nhỏ; nhờ vậy kiểm thử được mà không cần trình duyệt. */
function parse(source: string): MathNode {
    const root: MathNode = { name: 'root', attributes: {}, children: [], text: '' }, stack = [root];
    for (const [, close, name, attributes, self, text] of source.matchAll(/<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g)) {
        const top = stack[stack.length - 1];
        if (text !== undefined) top.text += decode(text);
        else if (close) { if (stack.length > 1) stack.pop(); }
        else {
            const node: MathNode = { name, attributes: Object.fromEntries([...attributes.matchAll(/([\w:-]+)="([^"]*)"/g)].map(match => [match[1], decode(match[2])])), children: [], text: '' };
            top.children.push(node);
            if (!self) stack.push(node);
        }
    }
    return root;
}

/** Một mẩu công thức: chữ thì để riêng để các mẩu liền nhau cùng kiểu được nhập làm một (số "0,375" không bị giãn quanh dấu phẩy). */
type Part = { text: string; kind: 'i' | 'p' | 'nor' | 'script' } | { xml: string };

const VECTOR = '\u20d7';
const ACCENTS: Record<string, string> = { '→': VECTOR, '⃗': VECTOR, '^': '\u0302', 'ˆ': '\u0302', '~': '\u0303', '˜': '\u0303', '˙': '\u0307', '¨': '\u0308', 'ˇ': '\u030c' };
const FENCE = /^[([{|)\]}‖⟨⟩⌊⌋⌈⌉]?$/;

export function mathToWord(mathml: string, look: MathLook): string {
    const size = Math.max(2, Math.round(look.size * 2));
    const word = (font: string) => `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}"/>${look.bold ? '<w:b/>' : ''}${look.color ? `<w:color w:val="${look.color}"/>` : ''}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr>`;
    const RUN = { i: look.bold ? '<m:rPr><m:sty m:val="bi"/></m:rPr>' : '', p: `<m:rPr><m:sty m:val="${look.bold ? 'b' : 'p'}"/></m:rPr>`, nor: '<m:rPr><m:nor/></m:rPr>', script: '<m:rPr><m:scr m:val="script"/><m:sty m:val="p"/></m:rPr>' };
    const write = (parts: Part[]) => {
        const joined: Part[] = [];
        for (const part of parts) {
            const last = joined[joined.length - 1];
            if ('text' in part && last && 'text' in last && last.kind === part.kind) last.text += part.text;
            else if (!('text' in part) || part.text) joined.push('text' in part ? { ...part } : part);
        }
        return joined.map(part => 'xml' in part ? part.xml : `<m:r>${RUN[part.kind]}${word(part.kind === 'nor' ? 'Times New Roman' : 'Cambria Math')}<m:t xml:space="preserve">${escape(part.text)}</m:t></m:r>`).join('');
    };
    /** Dãy phần tử; sin, cos, tan... đi với góc ngay sau nó thành một hàm của Word nên có khoảng cách đúng. */
    const all = (nodes: MathNode[], big: boolean) => {
        const parts: Part[] = [];
        for (let index = 0; index < nodes.length; index++) {
            const argument = nodes[index + 1]?.text === '\u2061' ? nodes[index + 2] : undefined;
            if (argument) { parts.push({ xml: `<m:func><m:fName>${group(nodes[index], big)}</m:fName><m:e>${group(argument, big)}</m:e></m:func>` }); index += 2; }
            else parts.push(...visit(nodes[index], big));
        }
        return parts;
    };
    const group = (node: MathNode | undefined, big = false) => write(node ? visit(node, big) : []);
    /** `\dfrac` giữa dòng chữ: Word tự thu nhỏ phân số, nên tăng cỡ tử và mẫu một bậc cho bằng bản in. */
    const LARGER = '<m:argPr><m:argSz m:val="1"/></m:argPr>';

    function visit(node: MathNode, big: boolean): Part[] {
        const { name, children, attributes } = node;
        // KaTeX chèn kí hiệu "áp dụng hàm" (không nhìn thấy) sau max, sin... ngay trong v_max^2; không bỏ qua thì lấy nhầm nó làm số mũ.
        const [first, second, third] = children.filter(child => child.text !== '\u2061');
        switch (name) {
            case 'annotation': case 'mphantom': return [];
            case 'mspace': return parseFloat(attributes.width ?? '0') > .1 ? [{ text: ' ', kind: 'nor' }] : [];
            case 'mtext': return [{ text: node.text, kind: 'nor' }];
            case 'mn': return [{ text: node.text, kind: 'p' }];
            case 'mi': return [{ text: node.text, kind: attributes.mathvariant === 'script' ? 'script' : attributes.mathvariant === 'normal' || [...node.text].length > 1 ? 'p' : 'i' }];
            case 'mo': { const text = node.text.replace(/[\u2061-\u2064]/g, ''); return text ? [{ text, kind: 'p' }] : []; }
            case 'mstyle': return all(children, attributes.displaystyle ? attributes.displaystyle === 'true' : big);
            case 'mfrac': return [{ xml: `<m:f>${attributes.linethickness?.startsWith('0') ? '<m:fPr><m:type m:val="noBar"/></m:fPr>' : ''}<m:num>${big ? LARGER : ''}${group(first)}</m:num><m:den>${big ? LARGER : ''}${group(second)}</m:den></m:f>` }];
            case 'msup': return [{ xml: `<m:sSup><m:e>${group(first, big)}</m:e><m:sup>${group(second)}</m:sup></m:sSup>` }];
            case 'msub': return [{ xml: `<m:sSub><m:e>${group(first, big)}</m:e><m:sub>${group(second)}</m:sub></m:sSub>` }];
            case 'msubsup': return [{ xml: `<m:sSubSup><m:e>${group(first, big)}</m:e><m:sub>${group(second)}</m:sub><m:sup>${group(third)}</m:sup></m:sSubSup>` }];
            case 'msqrt': return [{ xml: `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${write(all(children, big))}</m:e></m:rad>` }];
            case 'mroot': return [{ xml: `<m:rad><m:deg>${group(second)}</m:deg><m:e>${group(first, big)}</m:e></m:rad>` }];
            case 'mover': {
                const mark = second?.name === 'mo' ? second.text.trim() : '';
                if (/^[‾¯―—]$/.test(mark)) return [{ xml: `<m:bar><m:barPr><m:pos m:val="top"/></m:barPr><m:e>${group(first, big)}</m:e></m:bar>` }];
                if (ACCENTS[mark]) return [{ xml: `<m:acc><m:accPr><m:chr m:val="${ACCENTS[mark]}"/></m:accPr><m:e>${group(first, big)}</m:e></m:acc>` }];
                return [{ xml: `<m:limUpp><m:e>${group(first, big)}</m:e><m:lim>${group(second)}</m:lim></m:limUpp>` }];
            }
            case 'munder': return [{ xml: `<m:limLow><m:e>${group(first, big)}</m:e><m:lim>${group(second)}</m:lim></m:limLow>` }];
            case 'munderover': return [{ xml: `<m:limUpp><m:e><m:limLow><m:e>${group(first, big)}</m:e><m:lim>${group(second)}</m:lim></m:limLow></m:e><m:lim>${group(third)}</m:lim></m:limUpp>` }];
            case 'mtable': {
                const columns = Math.max(1, ...children.map(row => row.children.length));
                return [{ xml: `<m:m><m:mPr><m:mcs><m:mc><m:mcPr><m:count m:val="${columns}"/><m:mcJc m:val="left"/></m:mcPr></m:mc></m:mcs></m:mPr>${children.map(row =>
                    `<m:mr>${Array.from({ length: columns }, (_, index) => `<m:e>${group(row.children[index], big)}</m:e>`).join('')}</m:mr>`).join('')}</m:m>` }];
            }
            case 'mrow': {
                // \left( ... \right): ngoặc của Word tự cao theo nội dung bên trong.
                const last = children[children.length - 1], fence = (item?: MathNode) => item?.name === 'mo' && item.attributes.fence === 'true' && FENCE.test(item.text.trim());
                if (children.length > 1 && fence(first) && fence(last)) return [{ xml: `<m:d><m:dPr><m:begChr m:val="${escape(first.text.trim())}"/><m:endChr m:val="${escape(last.text.trim())}"/></m:dPr><m:e>${write(all(children.slice(1, -1), big))}</m:e></m:d>` }];
                return all(children, big);
            }
            default: return children.length ? all(children, big) : node.text.trim() ? [{ text: node.text, kind: 'p' }] : [];
        }
    }
    const xml = write(all(parse(mathml).children, false));
    return xml && `<m:oMath>${xml}</m:oMath>`;
}
