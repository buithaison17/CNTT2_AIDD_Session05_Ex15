import {useEffect, useState} from 'react';

export default function Rooms({onBookRoom}) {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [panel, setPanel] = useState(null); // {id, mode, list}
  const [typed, setTyped] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);

  const open = async (id, mode) => {
    setTyped('');
    setActionError('');
    const response = await fetch(`/api/rooms/${id}/bookings`);
    if (!response.ok) return setActionError('Không tải được lịch của phòng');
    setPanel({id, mode, list: await response.json()});
  };

  const retire = async (id) => {
    setBusy(true);
    const response = await fetch(`/api/rooms/${id}/retire`, {method: 'PATCH', body: JSON.stringify({confirmName: typed})});
    if (!response.ok) setActionError((await response.json()).error);
    else setPanel(null);
    setRooms(await (await fetch('/api/rooms?all=1')).json());
    setBusy(false);
  };

  const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const rows = (list) => (
    <ul>
      {list.map((b) => (
        <li key={b.id}>{b.date} {b.startTime}–{b.endTime} · {b.owner} · {b.title}{b.cancelledAt && ' (đã hủy)'}</li>
      ))}
    </ul>
  );

  useEffect(() => {
    let active = true;
    fetch('/api/rooms?all=1')
      .then((response) => {
        if (!response.ok) throw new Error('Không tải được danh sách phòng');
        return response.json();
      })
      .then((data) => {
        if (active) {
          setRooms(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <p className="status-text">Đang tải danh sách phòng...</p>;
  }

  if (error) {
    return <p className="error-text">{error}</p>;
  }

  if (rooms.length === 0) {
    return (
      <div className="empty-state">
        <p>Chưa có phòng họp nào.</p>
      </div>
    );
  }

  return (
    <section aria-label="Danh sách phòng họp">
      <p className="rooms-subtitle">Chọn phòng họp phù hợp và đặt lịch nhanh chóng</p>
      <div className="room-grid">
        {rooms.map((room) => (
          <article key={room.id} className="room-card">
            <div className="room-card-info">
              <h2 className="room-name">{room.name}</h2>
              <p className="room-capacity">Sức chứa: {room.capacity} người</p>
            </div>
            {room.retiredAt ? (
              <p className="error-text">Đã ngừng</p>
            ) : (
              <>
                <button type="button" className="btn-primary room-book-btn" onClick={() => onBookRoom(room.id)}>Đặt phòng này</button>
                <button type="button" className="btn-secondary" onClick={() => open(room.id, 'retire')}>Ngừng sử dụng</button>
              </>
            )}
            <button type="button" className="btn-secondary" onClick={() => open(room.id, 'history')}>Lịch sử</button>
            {panel?.id === room.id && panel.mode === 'history' && (
              <div>
                {panel.list.length ? rows(panel.list) : <p>Chưa có lịch.</p>}
                <button type="button" className="btn-secondary" onClick={() => setPanel(null)}>Đóng</button>
              </div>
            )}
            {panel?.id === room.id && panel.mode === 'retire' && !room.retiredAt && (() => {
              const upcoming = panel.list.filter((b) => !b.cancelledAt && `${b.date}T${b.endTime}` > now);
              return (
                <div className="retire-confirm">
                  <p><strong>Ngừng {room.name}?</strong> Không đặt mới hay đổi giờ được nữa. Chưa có chức năng bật lại. Lịch cũ được giữ.</p>
                  <p>{upcoming.length} lịch sắp tới vẫn hiệu lực, hãy báo cho chủ lịch:</p>
                  {rows(upcoming)}
                  <label>Gõ "{room.name}" để xác nhận <input value={typed} onChange={(e) => setTyped(e.target.value)} /></label>
                  {actionError && <p className="error-text">{actionError}</p>}
                  <button type="button" className="btn-primary" disabled={busy || typed !== room.name} onClick={() => retire(room.id)}>Xác nhận ngừng</button>{' '}
                  <button type="button" className="btn-secondary" onClick={() => setPanel(null)}>Giữ lại</button>
                </div>
              );
            })()}
          </article>
        ))}
      </div>
    </section>
  );
}
