import assert from 'node:assert/strict';

import { setTimeout as delay } from 'node:timers/promises';

import { Tab } from './client.mjs';

/** Демо-пользователи из `database/seeders/mod.rs`: Анна владеет списком, Борис — гость. */
export const OWNER = 'anna@example.com';
export const FRIEND = 'boris@example.com';
const RACERS = 12;

function reservationPath(page, giftId) {
    return `/wishlists/${page.page.props.wishlist.id}/gifts/${giftId}/reservation`;
}

function sharePath(page) {
    return new URL(page.page.props.wishlist.share_url).pathname;
}

function shareToken(page) {
    return shareTokenFromPath(sharePath(page));
}

function shareTokenFromPath(path) {
    return path.slice('/w/'.length);
}

function giftState(page, giftId) {
    return page.page.props.gifts.find((gift) => gift.id === giftId)?.reservation;
}

function listenerChannels(page) {
    return page.page.liveProps.gifts.listeners.map((listener) => listener.channel.name).sort();
}

function giftNamed(page, index) {
    return page.page.props.gifts[index];
}

/** После формы сервер отвечает редиректом: `302` для POST и `303` для остальных методов. */
function assertRedirect(result) {
    assert.ok(result.status === 302 || result.status === 303, `ожидался редирект, получен ${result.status}`);
}

function scenario(name, run) {
    return { name, run };
}

export const scenarios = [
    scenario('владелец списка не получает ни статусов броней, ни доступа к их каналу', async (context) => {
        const ownerPage = await context.owner.visit('/wishlists/1');
        const friendPage = await context.friend.visit(sharePath(ownerPage));
        const share = shareToken(ownerPage);

        context.pages = { ownerPage, friendPage, share };

        assert.equal(ownerPage.page.props.wishlist.is_owner, true);
        assert.equal(ownerPage.page.props.can_book, false);
        assert.equal(friendPage.page.props.wishlist.is_owner, false);
        assert.equal(friendPage.page.props.can_book, true);
        assert.deepEqual(
            ownerPage.page.props.gifts.map((gift) => gift.reservation),
            ownerPage.page.props.gifts.map(() => undefined),
        );
        assert.ok(friendPage.page.props.gifts.every((gift) => gift.reservation === 'available'));
        assert.deepEqual(listenerChannels(ownerPage), [`wishlists.${share}`]);
        assert.deepEqual(listenerChannels(friendPage), [`wishlists.${share}`, `wishlists.${share}.reservations`]);

        const reservations = `private-wishlists.${share}.reservations`;

        assert.equal(await context.owner.subscriptionAllowed(reservations), false);
        assert.equal(await context.friend.subscriptionAllowed(reservations), true);
        assert.equal(await context.friend.subscriptionAllowed('private-wishlists.unknown'), false);
    }),
    scenario('чужой список нельзя открыть по id: ответ как для несуществующего', async (context) => {
        const foreign = await context.friend.submit('GET', '/wishlists/1', undefined, '/wishlists');
        const missing = await context.friend.submit('GET', '/wishlists/999999', undefined, '/wishlists');

        // Обе страницы Inertia возвращает на главную с одним и тем же уведомлением, а API отвечает 404.
        assertRedirect(foreign);
        assert.equal(foreign.page.url, '/wishlists');
        assert.deepEqual(foreign.page.props.toast, missing.page.props.toast);
        assert.equal((await context.friend.json('GET', '/wishlists/1')).status, 404);
        assert.equal((await context.friend.json('GET', '/wishlists/999999')).status, 404);
    }),
    scenario('бронь приходит зрителям по WebSocket и минует владельца', async (context) => {
        const { ownerPage, friendPage, share } = context.pages;
        const gift = giftNamed(friendPage, 0);
        const ownerChannel = await context.owner.listen(`private-wishlists.${share}`, ['WishlistChanged']);
        const friendChannel = await context.friend.listen(`private-wishlists.${share}.reservations`, ['ReservationsChanged']);

        const booking = await context.friend.submit('POST', reservationPath(friendPage, gift.id), undefined, sharePath(ownerPage));

        assertRedirect(booking);
        assert.equal(booking.page.props.toast.kind, 'success');
        assert.equal(giftState(booking, gift.id), 'mine');

        await friendChannel.waitFor('ReservationsChanged');
        await delay(300);
        assert.equal(ownerChannel.received.length, 0);

        const refreshed = await context.friend.visit(sharePath(ownerPage));

        assert.equal(giftState(refreshed, gift.id), 'mine');

        const ownerView = await context.owner.visit(`/wishlists/${ownerPage.page.props.wishlist.id}`);

        assert.equal(giftState(ownerView, gift.id), undefined);

        const again = await context.friend.submit('POST', reservationPath(friendPage, gift.id), undefined, sharePath(ownerPage));

        assertRedirect(again);
        assert.equal(again.page.props.toast.kind, 'info');
    }),
    scenario('изменение списка приходит и владельцу, и зрителям', async (context) => {
        const { ownerPage, share } = context.pages;
        const ownerChannel = await context.owner.listen(`private-wishlists.${share}`, ['WishlistChanged']);
        const friendChannel = await context.friend.listen(`private-wishlists.${share}`, ['WishlistChanged']);
        const path = `/wishlists/${ownerPage.page.props.wishlist.id}/gifts`;

        const added = await context.owner.submit(
            'POST',
            path,
            { title: 'Настольная лампа', price: '1500', link: 'https://example.com/lamp' },
            `/wishlists/${ownerPage.page.props.wishlist.id}`,
        );

        assertRedirect(added);
        await ownerChannel.waitFor('WishlistChanged');
        await friendChannel.waitFor('WishlistChanged');

        const friendView = await context.friend.visit(sharePath(ownerPage));

        assert.ok(friendView.page.props.gifts.some((gift) => gift.title === 'Настольная лампа'));
    }),
    scenario('второй пользователь получает понятное уведомление о конфликте, а API — 409', async (context) => {
        const { friendPage } = context.pages;
        const gift = giftNamed(friendPage, 1);
        const path = reservationPath(friendPage, gift.id);
        const referer = sharePath(friendPage);

        assertRedirect((await context.friend.submit('POST', path, undefined, referer)));

        const rival = new Tab(context.app, context.reverb, context.key);

        await rival.register('Виктор', 'victor@example.com');

        const clash = await rival.submit('POST', path, undefined, referer);

        assertRedirect(clash);
        assert.equal(clash.page.props.toast.kind, 'error');
        assert.match(clash.page.props.toast.message, /забронировал/);
        assert.equal(giftState(clash, gift.id), 'taken');

        const api = await rival.json('POST', path);

        assert.equal(api.status, 409);
        assert.match(api.body.message, /забронировал/);

        rival.close();
    }),
    scenario(`при одновременной попытке ${RACERS} пользователей бронь получает ровно один`, async (context) => {
        const { friendPage } = context.pages;
        const gift = giftNamed(friendPage, 2);
        const path = reservationPath(friendPage, gift.id);
        const referer = sharePath(friendPage);
        const racers = [];

        for (let index = 1; index <= RACERS; index += 1) {
            const tab = new Tab(context.app, context.reverb, context.key);

            await tab.register(`Racer ${index}`, `racer${index}@example.com`);
            racers.push(tab);
        }

        const outcomes = await Promise.all(
            racers.map(async (tab) => ({ tab, result: await tab.submit('POST', path, undefined, referer) })),
        );
        const kinds = outcomes.map(({ result }) => result.page?.props?.toast?.kind ?? `статус ${result.status}`);
        const wins = outcomes.filter(({ result }) => result.page?.props?.toast?.kind === 'success');
        const losses = outcomes.filter(({ result }) => result.page?.props?.toast?.kind === 'error');

        assert.deepEqual(kinds.sort(), [...Array(RACERS - 1).fill('error'), 'success'], JSON.stringify(kinds));
        assert.equal(wins.length, 1, `успешных броней ${wins.length} из ${RACERS}`);
        assert.equal(losses.length, RACERS - 1);
        assert.equal(giftState(await wins[0].tab.visit(referer), gift.id), 'mine');
        assert.equal(giftState(await losses[0].tab.visit(referer), gift.id), 'taken');

        for (const tab of racers) {
            tab.close();
        }
    }),
    scenario('снять можно только собственную бронь', async (context) => {
        const { ownerPage, friendPage, share } = context.pages;
        const gift = giftNamed(friendPage, 0);
        const path = reservationPath(friendPage, gift.id);
        const referer = sharePath(ownerPage);

        const rival = new Tab(context.app, context.reverb, context.key);

        await rival.register('Третий', 'third@example.com');

        const foreign = await rival.submit('DELETE', path, undefined, referer);

        assert.equal(foreign.page.props.toast.kind, 'info');
        assert.equal(giftState(await context.friend.visit(referer), gift.id), 'mine');

        const owner = await context.owner.submit('POST', path, undefined, referer);

        assert.equal(owner.page.props.toast.kind, 'error');
        assert.match(owner.page.props.toast.message, /владелец/i);

        const channel = await context.friend.listen(`private-wishlists.${share}.reservations`, ['ReservationsChanged']);
        const cancelled = await context.friend.submit('DELETE', path, undefined, referer);

        assert.equal(cancelled.page.props.toast.kind, 'success');
        await channel.waitFor('ReservationsChanged');
        assert.equal(giftState(await context.friend.visit(referer), gift.id), 'available');

        const again = await context.friend.submit('DELETE', path, undefined, referer);

        assertRedirect(again);
        assert.equal(again.page.props.toast.kind, 'info');
    }),
    scenario('новая ссылка заменяет старую, а страницы по старой возвращаются на главную', async (context) => {
        const oldPath = sharePath(context.pages.ownerPage);
        const reset = await context.owner.submit(
            'PUT',
            `/wishlists/${context.pages.ownerPage.page.props.wishlist.id}/share-token`,
            undefined,
            `/wishlists/${context.pages.ownerPage.page.props.wishlist.id}`,
        );

        assertRedirect(reset);

        const newPath = new URL(reset.page.props.wishlist.share_url).pathname;

        assert.notEqual(newPath, oldPath);

        const stale = await context.friend.submit('GET', oldPath, undefined, '/wishlists');

        assert.equal(stale.status, 302);
        assert.equal((await context.friend.visit(newPath)).page.props.wishlist.is_owner, false);
    }),
];
